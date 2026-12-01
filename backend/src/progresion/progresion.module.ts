import { Module } from '@nestjs/common';
import { ProgresionController } from './progresion.controller.js';
import { ProgresionService } from './progresion.service.js';

@Module({
  controllers: [ProgresionController],
  providers: [ProgresionService],
  exports: [ProgresionService],
})
export class ProgresionModule {}
