import { BadRequestException } from '@nestjs/common';

/**
 * Photos and attachments are uploaded to our own server first (/files/upload -> /uploads/...). Only that path is accepted
 * afterwards, so nobody can show another person a picture or link from somewhere else.
 */
export const isOwnUpload = (u: unknown): u is string => typeof u === 'string' && u.length <= 500 && /^\/uploads\/[\w.\-]+$/.test(u);

/** Nothing given is fine (null). Anything else must be one of our own uploads. */
export function ownUploadOrNull(u: unknown): string | null {
  if (u === undefined || u === null || u === '') return null;
  if (!isOwnUpload(u)) throw new BadRequestException('Please upload the file through the app first');
  return u;
}
