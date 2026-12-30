import { ArgumentsHost, Catch, ExceptionFilter, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/**
 * Turns database errors caused by the request into proper client errors instead of a 500 with no explanation:
 *  - P2023: a value the database cannot read (e.g. an id in the URL that is not a UUID) -> 400
 *  - P2000, P2003, P2006, P2007, P2020, P2033: too long, too big, or pointing at something that is not there -> 400
 *  - a value of the wrong kind (text where a number goes) -> 400, and logged in case the mistake is ours
 *  - P2025: the record to update or delete does not exist -> 404
 * Anything else is left as the server error it is, and logged.
 */
const BAD_VALUE = new Set(['P2000', 'P2003', 'P2006', 'P2007', 'P2020', 'P2023', 'P2033']);

@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientValidationError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('PrismaExceptionFilter');

  catch(exception: Prisma.PrismaClientKnownRequestError | Prisma.PrismaClientValidationError, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse();
    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let error = 'Internal Server Error';

    const code = 'code' in exception ? exception.code : null;
    if (code === null) this.logger.warn(`Wrong kind of value: ${exception.message.split('\n').pop()}`);

    if (code === null || BAD_VALUE.has(code)) {
      status = HttpStatus.BAD_REQUEST; message = 'One of the values you sent is not valid'; error = 'Bad Request';
    } else if (code === 'P2025') {
      status = HttpStatus.NOT_FOUND; message = 'Not found'; error = 'Not Found';
    } else {
      this.logger.error(`${code}: ${exception.message.split('\n').pop()}`);
    }
    reply.status(status).send({ statusCode: status, message, error });
  }
}
