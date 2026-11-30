import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { serviceCities } from './places.js';

// The cities we operate in, without sign-in: both sign-up forms need the list before there is an account.
// It is the same list the website shows to anyone.
@ApiTags('maps')
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller('public')
export class PublicCitiesController {
  @Get('service-cities')
  cities() {
    return { cities: serviceCities() };
  }
}
