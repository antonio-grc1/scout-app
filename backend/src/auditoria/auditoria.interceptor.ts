import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, Observable, switchMap, tap } from 'rxjs';
import type { AuthenticatedRequest } from '../common/types/auth.types.js';
import { PrismaService } from '../prisma/prisma.service.js';

export const AUDITAR_KEY = 'auditoria:auditar';

export interface OpcionesAuditar {
  /** Qué se modificó, en lenguaje de la app (p. ej. 'Pago', 'Cargo', 'Rol'). */
  entidad: string;
  /** Qué se hizo (p. ej. 'CREAR', 'EDITAR', 'ELIMINAR', 'ANULAR'). */
  accion: string;
}

/** Deja registro en el historial cuando la operación termina bien. */
export const Auditar = (opciones: OpcionesAuditar) => SetMetadata(AUDITAR_KEY, opciones);

const CLAVES_OCULTAS =
  /pass|clave|token|secret|apiKey|credential|datosFijosJson|salud|alergia|medicacion|diagnostico|pdfBase64|contenidoBase64|p256dh|auth$/i;
const MAX_TEXTO = 300;
const MAX_ITEMS = 50;
const MAX_KEYS = 50;
const CAMPOS_RESULTADO = [
  'id',
  'nombre',
  'montoTotal',
  'monto',
  'montoFinal',
  'estado',
  'usuarioId',
  'cuentaId',
  'activo',
  'mensaje',
  'repetido',
] as const;

/** Copia acotada y sin secretos de lo que se mandó/devolvió, para que el registro sea legible y liviano. */
export function resumirParaAuditoria(valor: unknown, profundidad = 0): unknown {
  if (valor === null || valor === undefined) return valor ?? null;
  if (typeof valor === 'string') return valor.length > MAX_TEXTO ? `${valor.slice(0, MAX_TEXTO)}…` : valor;
  if (typeof valor === 'number' || typeof valor === 'boolean') return valor;
  if (valor instanceof Date) return valor.toISOString();
  if (typeof (valor as { toFixed?: unknown }).toFixed === 'function') return (valor as { toString(): string }).toString(); // Decimal
  if (profundidad >= 3) return '…';
  if (Array.isArray(valor)) {
    const items = valor.slice(0, MAX_ITEMS).map((v) => resumirParaAuditoria(v, profundidad + 1));
    return valor.length > MAX_ITEMS ? [...items, `(+${valor.length - MAX_ITEMS} más)`] : items;
  }
  if (typeof valor === 'object') {
    const out: Record<string, unknown> = {};
    const entradas = Object.entries(valor as Record<string, unknown>);
    let contadas = 0;
    for (const [k, v] of entradas) {
      if (CLAVES_OCULTAS.test(k)) continue;
      if (contadas >= MAX_KEYS) {
        out.__truncado = `+${entradas.length - contadas} claves`;
        break;
      }
      out[k] = resumirParaAuditoria(v, profundidad + 1);
      contadas++;
    }
    return out;
  }
  return null;
}

function resumirResultado(resultado: unknown): Record<string, unknown> | null {
  if (!resultado || typeof resultado !== 'object' || Array.isArray(resultado)) return null;
  const r = resultado as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const campo of CAMPOS_RESULTADO) {
    if (r[campo] !== undefined) out[campo] = resumirParaAuditoria(r[campo], 2);
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Para las ediciones: de qué tabla leer el registro antes del cambio y qué parámetro de la ruta
 * trae su id. Así el historial puede mostrar "valor anterior → valor nuevo".
 */
const ORIGEN_EDICION: Record<string, { modelo: string; param: string }> = {
  Pago: { modelo: 'pago', param: 'id' },
  Cargo: { modelo: 'cargoMiembro', param: 'id' },
  Cuenta: { modelo: 'cuentaFinanciera', param: 'id' },
  Gasto: { modelo: 'gasto', param: 'id' },
  Ingreso: { modelo: 'movimientoFinanciero', param: 'id' },
  Rol: { modelo: 'rol', param: 'id' },
  RecursoBiblioteca: { modelo: 'recursoBiblioteca', param: 'id' },
  ActividadCalendario: { modelo: 'actividadCalendario', param: 'id' },
  EtapaProgresion: { modelo: 'etapaProgresion', param: 'id' },
  HitoProgresion: { modelo: 'hitoProgresion', param: 'id' },
  AccionPropiaCarta: { modelo: 'accionPropiaCarta', param: 'accionId' },
  MetaPlanPersonal: { modelo: 'metaPlanPersonal', param: 'metaId' },
  ExperienciaRamaMiembro: { modelo: 'experienciaRamaMiembro', param: 'experienciaId' },
  InsigniaMiembro: { modelo: 'insigniaMiembro', param: 'insigniaId' },
  ConceptoCuota: { modelo: 'conceptoCuota', param: 'id' },
  PlanCuotaMensual: { modelo: 'planCuotaMensual', param: 'id' },
  GrupoFamiliar: { modelo: 'grupoFamiliar', param: 'id' },
  RubroContable: { modelo: 'rubroContable', param: 'id' },
  Evento: { modelo: 'evento', param: 'id' },
  PedidoEvento: { modelo: 'pedidoEvento', param: 'id' },
  ElementoInventario: { modelo: 'elementoInventario', param: 'id' },
  NecesidadInventario: { modelo: 'necesidadInventario', param: 'id' },
  Encuesta: { modelo: 'encuesta', param: 'id' },
  DocumentoEducador: { modelo: 'documentoEducador', param: 'id' },
  Preinscripcion: { modelo: 'preinscripcion', param: 'id' },
  CicloPrograma: { modelo: 'cicloPrograma', param: 'id' },
  PlanReunion: { modelo: 'planReunion', param: 'id' },
  ActividadPlanReunion: { modelo: 'actividadPlanReunion', param: 'id' },
  TipoActividadPrograma: { modelo: 'tipoActividadPrograma', param: 'id' },
  AsignacionRol: { modelo: 'asignacionMiembro', param: 'id' },
  NotaMiembro: { modelo: 'notaMiembro', param: 'id' },
  Rama: { modelo: 'rama', param: 'id' },
  UnidadOrganizativa: { modelo: 'unidadOrganizativa', param: 'id' },
  Campamento: { modelo: 'campamento', param: 'id' },
  PlantillaFormulario: { modelo: 'plantillaFormulario', param: 'id' },
};

const CLAVES_IGNORADAS_ANTES = new Set([
  'id',
  'passwordHash',
  'tokenVersion',
  'createdAt',
  'updatedAt',
  'recuperoTokenHash',
  'calendarioFeedToken',
]);

/** De lo que tenía el registro, solo los campos que se mandaron a cambiar. */
export function valoresAnteriores(
  registro: Record<string, unknown> | null,
  datos: unknown,
): Record<string, unknown> | null {
  if (!registro || !datos || typeof datos !== 'object' || Array.isArray(datos)) return null;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(datos)) {
    if (k in registro && !CLAVES_OCULTAS.test(k) && !CLAVES_IGNORADAS_ANTES.has(k)) {
      out[k] = resumirParaAuditoria(registro[k], 1);
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

function idNumerico(valor: unknown): number | null {
  const n = typeof valor === 'string' ? Number(valor) : valor;
  return typeof n === 'number' && Number.isInteger(n) && n > 0 && n <= 2_147_483_647 ? n : null;
}

/**
 * Interceptor global: en los endpoints marcados con @Auditar() guarda quién hizo el cambio, sobre
 * qué registro y con qué datos (sin secretos). Si guardar el registro falla, la operación del
 * usuario no se ve afectada: se reporta el error y sigue.
 */
@Injectable()
export class AuditoriaInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditoriaInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const opciones = this.reflector.get<OpcionesAuditar | undefined>(AUDITAR_KEY, ctx.getHandler());
    if (!opciones) return next.handle();

    const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return from(this.leerAntes(opciones, req)).pipe(
      switchMap((antes) => next.handle().pipe(tap((resultado) => this.registrar(opciones, req, resultado, antes)))),
    );
  }

  /** Estado previo de lo que se va a editar. Si no se puede leer, se registra igual sin "antes". */
  private async leerAntes(opciones: OpcionesAuditar, req: AuthenticatedRequest): Promise<Record<string, unknown> | null> {
    const origen = opciones.accion === 'EDITAR' ? ORIGEN_EDICION[opciones.entidad] : undefined;
    const id = origen ? idNumerico((req.params as Record<string, string> | undefined)?.[origen.param]) : null;
    if (!origen || !id) return null;
    try {
      const delegado = (this.prisma as unknown as Record<string, { findUnique(a: unknown): Promise<unknown> }>)[origen.modelo];
      const registro = (await delegado.findUnique({ where: { id } })) as Record<string, unknown> | null;
      return valoresAnteriores(registro, req.body);
    } catch (e) {
      this.logger.warn(`No se pudo leer el estado previo de ${opciones.entidad} ${id}: ${(e as Error).message}`);
      return null;
    }
  }

  private registrar(
    opciones: OpcionesAuditar,
    req: AuthenticatedRequest,
    resultado: unknown,
    antes: Record<string, unknown> | null,
  ): void {
    // Reintento de algo ya hecho: se devolvió la respuesta guardada, no hubo un cambio nuevo.
    if (req.operacionRepetida) return;
    const params = (req.params ?? {}) as Record<string, string>;
    const r = resultado as Record<string, unknown> | null;
    const paramClave = ORIGEN_EDICION[opciones.entidad]?.param ?? 'id';
    const entidadId =
      idNumerico(params[paramClave]) ??
      idNumerico(params.id) ??
      idNumerico(r?.id) ??
      idNumerico(r?.pagoId);
    void this.prisma.registroAuditoria
      .create({
        data: {
          usuarioId: req.user?.sub ?? null,
          accion: opciones.accion,
          entidad: opciones.entidad,
          entidadId,
          ruta: `${req.method} ${req.originalUrl ?? req.url}`.slice(0, 200),
          detalleJson: {
            params: resumirParaAuditoria(params),
            datos: resumirParaAuditoria(req.body ?? null),
            ...(antes ? { antes } : {}),
            resultado: resumirResultado(resultado),
          } as object,
        },
      })
      .catch((e: unknown) => {
        this.logger.error(`No se pudo guardar el historial de ${opciones.entidad} ${opciones.accion}`, e as Error);
      });
  }
}
