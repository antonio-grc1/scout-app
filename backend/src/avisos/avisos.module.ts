import { Module } from '@nestjs/common';
import { AvisosController } from './avisos.controller.js';
import { AvisosService } from './avisos.service.js';
import { EncuestasController } from './encuestas.controller.js';
import { EncuestasService } from './encuestas.service.js';
import { WebPushService } from './web-push.service.js';

@Module({
  // EncuestasController va primero para que /avisos/encuestas no colisione con /avisos/:id.
  controllers: [EncuestasController, AvisosController],
  providers: [AvisosService, EncuestasService, WebPushService],
  exports: [AvisosService, EncuestasService, WebPushService],
})
export class AvisosModule {}
