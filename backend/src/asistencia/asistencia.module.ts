import { Module } from '@nestjs/common';
import { AsistenciaController } from './asistencia.controller.js';
import { AsistenciaService } from './asistencia.service.js';

@Module({
  controllers: [AsistenciaController],
  providers: [AsistenciaService],
})
export class AsistenciaModule {}
