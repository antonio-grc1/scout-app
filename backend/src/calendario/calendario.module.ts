import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module.js';
import { CalendarioController } from './calendario.controller.js';
import { CalendarioService } from './calendario.service.js';

@Module({
  imports: [AvisosModule],
  controllers: [CalendarioController],
  providers: [CalendarioService],
  exports: [CalendarioService],
})
export class CalendarioModule {}
