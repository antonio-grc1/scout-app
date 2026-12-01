import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AsistenciaModule } from './asistencia/asistencia.module.js';
import { AuditoriaModule } from './auditoria/auditoria.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AvisosModule } from './avisos/avisos.module.js';
import { CampamentosModule } from './campamentos/campamentos.module.js';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard.js';
import { ScopedRbacGuard } from './common/guards/scoped-rbac.guard.js';
import { LegajosModule } from './legajos/legajos.module.js';
import { MailerModule } from './mailer/mailer.module.js';
import { MiembrosModule } from './miembros/miembros.module.js';
import { OrganizacionModule } from './organizacion/organizacion.module.js';
import { PasesModule } from './pases/pases.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RecordatoriosModule } from './recordatorios/recordatorios.module.js';
import { TesoreriaModule } from './tesoreria/tesoreria.module.js';

@Module({
  imports: [
    PrismaModule,
    MailerModule,
    AuthModule,
    OrganizacionModule,
    MiembrosModule,
    PasesModule,
    LegajosModule,
    TesoreriaModule,
    AvisosModule,
    CampamentosModule,
    AuditoriaModule,
    AsistenciaModule,
    RecordatoriosModule,
  ],
  providers: [
    // El orden importa: primero autenticación, luego RBAC con alcance.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: ScopedRbacGuard },
  ],
})
export class AppModule {}
