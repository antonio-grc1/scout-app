import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module.js';
import { ProgresionController } from './progresion.controller.js';
import { ProgresionService } from './progresion.service.js';

@Module({
  imports: [AvisosModule],
  controllers: [ProgresionController],
  providers: [ProgresionService],
  exports: [ProgresionService],
})
export class ProgresionModule {}
