import { Module } from '@nestjs/common';
import { AvisosModule } from '../avisos/avisos.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ProgramaController } from './programa.controller.js';
import { ProgramaService } from './programa.service.js';

@Module({
  imports: [PrismaModule, AvisosModule],
  controllers: [ProgramaController],
  providers: [ProgramaService],
  exports: [ProgramaService],
})
export class ProgramaModule {}
