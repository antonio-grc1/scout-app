import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module.js';
import { LegajosController } from './legajos.controller.js';
import { LegajosService } from './legajos.service.js';

@Module({
  imports: [AvisosModule],
  controllers: [LegajosController],
  providers: [LegajosService],
  exports: [LegajosService],
})
export class LegajosModule {}
