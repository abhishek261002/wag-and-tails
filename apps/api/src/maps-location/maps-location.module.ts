import { Module } from '@nestjs/common';
import { MapsLocationService } from './maps-location.service.js';
import { MapsController } from './maps.controller.js';
import { PublicCitiesController } from './public-cities.controller.js';

@Module({
  providers: [MapsLocationService],
  controllers: [MapsController, PublicCitiesController],
  exports: [MapsLocationService],
})
export class MapsLocationModule {}
