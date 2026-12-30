import type { PrismaService } from '../../prisma/prisma.service.js';
import type { AlcanceAcceso, AuthUser } from '../types/auth.types.js';
import { resolverAlcance } from './alcance.util.js';

/**
 * Usuarios activos que tienen alguno de `permisos` en una asignación vigente, con el alcance
 * efectivo que tendrían al usarlo (mismo cálculo que el guard). Sirve para elegir a quién avisar.
 */
export async function usuariosConPermiso(
  prisma: PrismaService,
  permisos: string[],
): Promise<Array<{ usuarioId: number; alcance: AlcanceAcceso }>> {
  const expandidos = new Set<string>(permisos);
  for (const p of permisos) {
    if (p.endsWith('.ver')) {
      expandidos.add(`${p.slice(0, -4)}.editar`);
      if (p === 'cobranzas.ver' || p === 'planes.ver' || p === 'eventos.ver') {
        expandidos.add('caja.editar');
      }
      if (p === 'roles.ver') {
        expandidos.add('organizacion.ver');
        expandidos.add('organizacion.editar');
      }
      if (p === 'organizacion.ver') {
        expandidos.add('roles.ver');
        expandidos.add('roles.editar');
      }
    }
  }
  const asignaciones = await prisma.asignacionMiembro.findMany({
    where: {
      activo: true,
      usuario: { activo: true },
      unidad: { activa: true },
      rol: { activo: true, permisos: { some: { permiso: { clave: { in: [...expandidos] } } } } },
    },
    select: {
      usuarioId: true,
      unidadId: true,
      rol: {
        select: {
          nombre: true,
          alcancePorDefecto: true,
          permisos: { select: { alcance: true, permiso: { select: { clave: true } } } },
        },
      },
    },
  });

  const porUsuario = new Map<number, AuthUser>();
  for (const a of asignaciones) {
    const user = porUsuario.get(a.usuarioId) ?? {
      sub: a.usuarioId,
      dni: '',
      requiereCambioClave: false,
      asignaciones: [],
    };
    user.asignaciones.push({
      unidadId: a.unidadId,
      unidadNombre: '',
      rol: a.rol.nombre,
      alcance: a.rol.alcancePorDefecto,
      permisos: a.rol.permisos.map((rp) => rp.permiso.clave),
      permisosAlcance: Object.fromEntries(a.rol.permisos.map((rp) => [rp.permiso.clave, rp.alcance])),
    });
    porUsuario.set(a.usuarioId, user);
  }

  const resultado: Array<{ usuarioId: number; alcance: AlcanceAcceso }> = [];
  for (const user of porUsuario.values()) {
    const alcance = resolverAlcance(user, permisos);
    if (alcance) resultado.push({ usuarioId: user.sub, alcance });
  }
  return resultado;
}
