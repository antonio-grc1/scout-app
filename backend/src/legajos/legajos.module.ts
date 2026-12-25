import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module.js';
import { DocumentosEducadorController } from './documentos-educador.controller.js';
import { DocumentosEducadorService } from './documentos-educador.service.js';
import { LegajosController } from './legajos.controller.js';
import { LegajosService } from './legajos.service.js';

@Module({
  imports: [AvisosModule],
  // DocumentosEducadorController va antes para evitar colisiones con rutas dinámicas.
  controllers: [DocumentosEducadorController, LegajosController],
  providers: [LegajosService, DocumentosEducadorService],
  exports: [LegajosService, DocumentosEducadorService],
})
export class LegajosModule {}
