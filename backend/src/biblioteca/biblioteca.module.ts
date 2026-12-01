import { Module } from '@nestjs/common';
import { BibliotecaController } from './biblioteca.controller.js';
import { BibliotecaService } from './biblioteca.service.js';

@Module({
  controllers: [BibliotecaController],
  providers: [BibliotecaService],
  exports: [BibliotecaService],
})
export class BibliotecaModule {}
