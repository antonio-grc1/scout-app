import { Controller, ForbiddenException, Get, Query } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { Alcance, RequirePermission } from '../common/decorators/auth.decorators.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import type { AlcanceAcceso } from '../common/types/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { parsearLimiteDia } from '../tesoreria/tesoreria-shared.js';

const fecha = z.iso.date('Fecha inválida (AAAA-MM-DD)');

export const ListarAuditoriaSchema = z.object({
  entidad: z.string().trim().max(40).optional(),
  usuarioId: z.coerce.number().int().positive().optional(),
  desde: fecha.optional(),
  hasta: fecha.optional(),
  pagina: z.coerce.number().int().min(1).default(1),
  porPagina: z.coerce.number().int().min(1).max(100).default(50),
});
export type ListarAuditoriaDto = z.infer<typeof ListarAuditoriaSchema>;

@Controller('auditoria')
export class AuditoriaController {
  constructor(private readonly prisma: PrismaService) {}

  /** Historial de cambios sensibles, del más reciente al más antiguo. Solo alcance global. */
  @RequirePermission('auditoria.ver')
  @Get()
  async listar(
    @Alcance() alcance: AlcanceAcceso,
    @Query(new ZodValidationPipe(ListarAuditoriaSchema)) q: ListarAuditoriaDto,
  ) {
    if (alcance.tipo !== 'GLOBAL') {
      throw new ForbiddenException('El historial de cambios solo está disponible con alcance global');
    }
    const fechaFiltro: Prisma.DateTimeFilter = {};
    if (q.desde) fechaFiltro.gte = parsearLimiteDia(q.desde, false);
    if (q.hasta) fechaFiltro.lte = parsearLimiteDia(q.hasta, true);
    const where: Prisma.RegistroAuditoriaWhereInput = {
      ...(q.entidad ? { entidad: q.entidad } : {}),
      ...(q.usuarioId ? { usuarioId: q.usuarioId } : {}),
      ...(q.desde || q.hasta ? { fecha: fechaFiltro } : {}),
    };

    const [total, registros, entidades] = await Promise.all([
      this.prisma.registroAuditoria.count({ where }),
      this.prisma.registroAuditoria.findMany({
        where,
        orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        skip: (q.pagina - 1) * q.porPagina,
        take: q.porPagina,
        include: { usuario: { select: { id: true, nombre: true, apellido: true } } },
      }),
      this.prisma.registroAuditoria.findMany({
        distinct: ['entidad'],
        select: { entidad: true },
        orderBy: { entidad: 'asc' },
      }),
    ]);

    return {
      total,
      pagina: q.pagina,
      porPagina: q.porPagina,
      entidades: entidades.map((e) => e.entidad),
      registros,
    };
  }
}
