import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module.js';
import { TesoreriaModule } from '../tesoreria/tesoreria.module.js';
import { MiembrosController } from './miembros.controller.js';
import { MiembrosService } from './miembros.service.js';
import { PreinscripcionRateLimitGuard } from './preinscripcion-rate-limit.guard.js';
import { PreinscripcionesController } from './preinscripciones.controller.js';
import { PreinscripcionesService } from './preinscripciones.service.js';

@Module({
  imports: [TesoreriaModule, AvisosModule],
  // PreinscripcionesController va antes para evitar colisión con /miembros/:id.
  controllers: [PreinscripcionesController, MiembrosController],
  providers: [MiembrosService, PreinscripcionesService, PreinscripcionRateLimitGuard],
  exports: [MiembrosService, PreinscripcionesService],
})
export class MiembrosModule {}

