import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module.js';
import { TesoreriaBecasController } from './tesoreria-becas.controller.js';
import { TesoreriaBecasService } from './tesoreria-becas.service.js';
import { TesoreriaComprobantesController } from './tesoreria-comprobantes.controller.js';
import { TesoreriaComprobantesService } from './tesoreria-comprobantes.service.js';
import { TesoreriaController } from './tesoreria.controller.js';
import { TesoreriaCajaService } from './tesoreria-caja.service.js';
import { TesoreriaCuotasService } from './tesoreria-cuotas.service.js';
import { TesoreriaEventosService } from './tesoreria-eventos.service.js';
import { TesoreriaService } from './tesoreria.service.js';

@Module({
  imports: [AvisosModule],
  controllers: [TesoreriaController, TesoreriaComprobantesController, TesoreriaBecasController],
  providers: [
    TesoreriaCuotasService,
    TesoreriaCajaService,
    TesoreriaEventosService,
    TesoreriaComprobantesService,
    TesoreriaBecasService,
    TesoreriaService,
  ],
  exports: [
    TesoreriaService,
    TesoreriaCuotasService,
    TesoreriaCajaService,
    TesoreriaEventosService,
    TesoreriaComprobantesService,
    TesoreriaBecasService,
  ],
})
export class TesoreriaModule {}
