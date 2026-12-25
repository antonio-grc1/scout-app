import type { QueryClient } from '@tanstack/react-query';
import { api } from '../api/client';

export type EstadoHitoProgreso = 'PENDIENTE' | 'EN_PROGRESO' | 'LOGRADO';
export type EstadoEntregaInsignia = 'PENDIENTE_ENTREGA' | 'ENTREGADA';
export type MazoCartas = 'LOBATOS' | 'SCOUT' | 'CAMINANTES';
export type EstadoMetaRover = 'EN_CURSO' | 'LOGRADA' | 'PAUSADA';
export type RamaExperienciaCodigo = 'CAMINANTES' | 'ROVERS';

export const AREAS_CRECIMIENTO_SUGERIDAS = [
  // 4 Áreas de Desarrollo APJ (Lobatos, Scouts, Caminantes)
  'Salud y bienestar',
  'Paz y Desarrollo',
  'Ambiente',
  'Habilidades para la vida',
  // 6 Áreas de Crecimiento / Rutas (Rovers y catálogo clásico)
  'Corporalidad',
  'Creatividad',
  'Carácter',
  'Afectividad',
  'Sociabilidad',
  'Espiritualidad',
] as const;

export interface UsuarioResumenCorto {
  id: number;
  nombre: string;
  apellido: string;
}

export interface HitoProgresoMiembro {
  id: number;
  titulo: string;
  areaCrecimiento: string | null;
  descripcion: string | null;
  orden: number;
  estado: EstadoHitoProgreso;
  fechaLogro: string | null;
  observaciones: string | null;
  validadoPor: UsuarioResumenCorto | null;
}

export interface EtapaProgresoMiembro {
  id: number;
  nombre: string;
  descripcion: string | null;
  orden: number;
  color: string | null;
  totalHitos: number;
  logrados: number;
  enProgreso: number;
  porcentaje: number;
  hitos: HitoProgresoMiembro[];
}

export interface RamaProgresoMiembro {
  ramaId: number;
  ramaNombre: string;
  esActual: boolean;
  /** Puede registrar hitos de esta rama. Falta en respuestas guardadas sin conexión por versiones anteriores. */
  puedeEditar?: boolean;
  totalHitos: number;
  logrados: number;
  enProgreso: number;
  porcentaje: number;
  etapas: EtapaProgresoMiembro[];
}

export interface RespuestaProgresoMiembro {
  usuarioId: number;
  ramaActual: { id: number; nombre: string } | null;
  puedeEditar: boolean;
  resumenActual: {
    totalHitos: number;
    logrados: number;
    enProgreso: number;
    porcentaje: number;
  };
  ramas: RamaProgresoMiembro[];
}

export interface HitoCatalogoProgresion {
  id: number;
  etapaId: number;
  titulo: string;
  areaCrecimiento: string | null;
  descripcion: string | null;
  orden: number;
  activo: boolean;
}

export interface EtapaCatalogoProgresion {
  id: number;
  ramaId: number;
  nombre: string;
  descripcion: string | null;
  orden: number;
  color: string | null;
  activa: boolean;
  hitos: HitoCatalogoProgresion[];
}

export interface RamaCatalogoProgresion {
  id: number;
  nombre: string;
  ordenProgresion: number;
  activa: boolean;
  puedeEditar: boolean;
  etapasProgresion: EtapaCatalogoProgresion[];
}

export interface CartaMiembroEstado {
  cartaNumero: number;
  elegida: boolean;
  notas: string | null;
  updatedAt: string;
}

export interface DesafioCartaEstado {
  cartaNumero: number;
  desafioCodigo: string;
  cumplidoPorMiembro: boolean;
  fechaCumplido: string | null;
  validadoPor: UsuarioResumenCorto | null;
  fechaValidacion: string | null;
}

export interface AccionPropiaCartaEstado {
  id: number;
  cartaNumero: number;
  texto: string;
  cumplidoPorMiembro: boolean;
  fechaCumplido: string | null;
  validadoPor: UsuarioResumenCorto | null;
  fechaValidacion: string | null;
}

export interface RespuestaCartasMiembro {
  usuarioId: number;
  mazo: MazoCartas;
  esPropio: boolean;
  puedeEditar: boolean;
  puedeValidar: boolean;
  cartas: CartaMiembroEstado[];
  desafios: DesafioCartaEstado[];
  accionesPropias: AccionPropiaCartaEstado[];
}

export interface PlanPersonalRoverEstado {
  visionFuturo: string | null;
  etapaActual: string;
  fechaCompromisoRover: string | null;
  fechaReflexionRuta: string | null;
  fechaPartida: string | null;
  notasReflexion: string | null;
  updatedAt: string | null;
}

export interface MetaPlanPersonalEstado {
  id: number;
  ruta: string;
  competenciaCodigo: string | null;
  titulo: string;
  acciones: string | null;
  plazo: string | null;
  recursos: string | null;
  estado: EstadoMetaRover;
  autoevaluacion: string | null;
  devolucionEducador: string | null;
  fechaLogro: string | null;
  validadoPor: UsuarioResumenCorto | null;
  updatedAt: string;
}

export interface RespuestaPlanRover {
  usuarioId: number;
  esPropio: boolean;
  puedeEditar: boolean;
  puedeValidar: boolean;
  plan: PlanPersonalRoverEstado;
  metas: MetaPlanPersonalEstado[];
}

export interface ExperienciaRamaEstado {
  id: number;
  ramaCodigo: RamaExperienciaCodigo;
  tipo: string;
  campoAccion: string | null;
  titulo: string;
  rol: 'PARTICIPANTE' | 'LIDER';
  etapaProyecto: string | null;
  fechaInicio: string | null;
  fechaFin: string | null;
  notas: string | null;
  validadoPor: UsuarioResumenCorto | null;
  fechaValidacion: string | null;
}

export interface RespuestaExperienciasRama {
  usuarioId: number;
  ramaCodigo: RamaExperienciaCodigo | null;
  esPropio: boolean;
  puedeEditar: boolean;
  puedeValidar: boolean;
  experiencias: ExperienciaRamaEstado[];
}

export interface InsigniaMiembroEstado {
  id: number;
  ramaId: number | null;
  rama: { id: number; nombre: string } | null;
  tipo: string;
  nombre: string;
  area: string | null;
  fase: string | null;
  personaExperta: string | null;
  estadoEntrega?: EstadoEntregaInsignia;
  fechaEntrega: string | null;
  observaciones: string | null;
  registradoPor: UsuarioResumenCorto | null;
}

export interface ResumenCompraCeremonia {
  tipo: string;
  nombre: string;
  ramaNombre: string | null;
  cantidad: number;
}

export interface ItemCeremoniaPendiente {
  id: number;
  usuarioId: number;
  nombreMiembro: string;
  apellidoMiembro: string;
  unidadId: number | null;
  unidadNombre: string | null;
  ramaId: number | null;
  ramaNombre: string | null;
  tipo: string;
  nombre: string;
  area: string | null;
  observaciones: string | null;
  createdAt: string;
  registradoPor: UsuarioResumenCorto | null;
}

export interface RespuestaCeremoniasPendientes {
  totalPendientes: number;
  resumenCompras: ResumenCompraCeremonia[];
  items: ItemCeremoniaPendiente[];
}

export interface RespuestaInsigniasMiembro {
  usuarioId: number;
  esPropio: boolean;
  puedeEditar: boolean;
  insignias: InsigniaMiembroEstado[];
}

export interface UnidadPanelProgresion {
  id: number;
  nombre: string;
  ramaId: number;
  ramaNombre: string;
}

export interface MiembroPanelProgresion {
  usuarioId: number;
  nombre: string;
  apellido: string;
  dni: string;
  unidadId: number;
  unidadNombre: string;
  ramaId: number;
  ramaNombre: string;
  hitosTotal: number;
  hitosLogrados: number;
  porcentajeHitos: number;
  cartasElegidas: number;
  desafiosCumplidos: number;
  desafiosValidados: number;
  pendientesValidar: number;
  etapaRoverActual: string | null;
  metasRoverTotal: number;
  metasRoverLogradas: number;
  camposCubiertos: number;
  insigniasTotal: number;
}

export interface RespuestaPanelProgresion {
  unidades: UnidadPanelProgresion[];
  miembros: MiembroPanelProgresion[];
  puedeEditarCatalogo: boolean;
}

// ---------------- Panel de Rama (Educadores) ----------------

export async function obtenerPanelProgresion(
  unidadId?: number,
): Promise<RespuestaPanelProgresion> {
  const qs = unidadId ? `?unidadId=${unidadId}` : '';
  const { data } = await api.get<RespuestaPanelProgresion>(`/progresion/panel${qs}`);
  return data;
}

// ---------------- Etapas e Hitos ----------------

export async function obtenerProgresoMiembro(
  usuarioId: number,
): Promise<RespuestaProgresoMiembro> {
  const { data } = await api.get<RespuestaProgresoMiembro>(`/progresion/miembros/${usuarioId}`);
  return data;
}

export async function actualizarProgresoHito(
  usuarioId: number,
  hitoId: number,
  payload: {
    estado: EstadoHitoProgreso;
    fechaLogro?: string | null;
    observaciones?: string | null;
  },
) {
  const { data } = await api.put(`/progresion/miembros/${usuarioId}/hitos/${hitoId}`, payload);
  return data;
}

export async function listarCatalogoProgresion(params?: {
  ramaId?: number;
  incluirInactivas?: boolean;
}): Promise<RamaCatalogoProgresion[]> {
  const qs = new URLSearchParams();
  if (params?.ramaId) qs.set('ramaId', String(params.ramaId));
  if (params?.incluirInactivas) qs.set('incluirInactivas', 'true');
  const sufijo = qs.toString() ? `?${qs.toString()}` : '';
  const { data } = await api.get<RamaCatalogoProgresion[]>(`/progresion/catalogo${sufijo}`);
  return Array.isArray(data) ? data : [];
}

export async function crearEtapaProgresion(payload: {
  ramaId: number;
  nombre: string;
  descripcion?: string | null;
  orden?: number;
  color?: string | null;
}) {
  const { data } = await api.post('/progresion/etapas', payload);
  return data;
}

export async function editarEtapaProgresion(
  id: number,
  payload: {
    nombre?: string;
    descripcion?: string | null;
    orden?: number;
    color?: string | null;
    activa?: boolean;
  },
) {
  const { data } = await api.patch(`/progresion/etapas/${id}`, payload);
  return data;
}

export async function eliminarEtapaProgresion(id: number) {
  const { data } = await api.delete(`/progresion/etapas/${id}`);
  return data;
}

export async function crearHitoProgresion(payload: {
  etapaId: number;
  titulo: string;
  areaCrecimiento?: string | null;
  descripcion?: string | null;
  orden?: number;
}) {
  const { data } = await api.post('/progresion/hitos', payload);
  return data;
}

export async function editarHitoProgresion(
  id: number,
  payload: {
    titulo?: string;
    areaCrecimiento?: string | null;
    descripcion?: string | null;
    orden?: number;
    activo?: boolean;
  },
) {
  const { data } = await api.patch(`/progresion/hitos/${id}`, payload);
  return data;
}

export async function eliminarHitoProgresion(id: number) {
  const { data } = await api.delete(`/progresion/hitos/${id}`);
  return data;
}

export interface PendienteValidacionProgresionItem {
  tipo: 'DESAFIO_CARTA' | 'ACCION_PROPIA' | 'EXPERIENCIA' | 'META_ROVER';
  id: number;
  usuarioId: number;
  nombre: string;
  apellido: string;
  unidadNombre: string | null;
  ramaNombre: string | null;
  mazo?: MazoCartas;
  cartaNumero?: number;
  desafioCodigo?: string;
  titulo: string;
  subtitulo: string;
  fecha: string;
}

export async function obtenerPendientesDetalleProgresion(
  unidadId?: number,
): Promise<PendienteValidacionProgresionItem[]> {
  const qs = unidadId ? `?unidadId=${unidadId}` : '';
  const { data } = await api.get<PendienteValidacionProgresionItem[]>(
    `/progresion/pendientes-detalle${qs}`,
  );
  return Array.isArray(data) ? data : [];
}

// ---------------- Mazos interactivos (Lobatos · Scout · Caminantes) ----------------

export async function obtenerCartasMiembro(
  usuarioId: number,
  mazo: MazoCartas = 'SCOUT',
): Promise<RespuestaCartasMiembro> {
  const { data } = await api.get<RespuestaCartasMiembro>(
    `/progresion/miembros/${usuarioId}/cartas?mazo=${encodeURIComponent(mazo)}`,
  );
  return data;
}

export async function actualizarCartaMiembro(
  usuarioId: number,
  cartaNumero: number,
  payload: { elegida?: boolean; notas?: string | null },
  mazo: MazoCartas = 'SCOUT',
): Promise<CartaMiembroEstado> {
  const { data } = await api.put<CartaMiembroEstado>(
    `/progresion/miembros/${usuarioId}/cartas/${cartaNumero}?mazo=${encodeURIComponent(mazo)}`,
    payload,
  );
  return data;
}

export async function actualizarDesafioCarta(
  usuarioId: number,
  cartaNumero: number,
  desafioCodigo: string,
  payload: { cumplido?: boolean; validado?: boolean },
  mazo: MazoCartas = 'SCOUT',
): Promise<DesafioCartaEstado> {
  const { data } = await api.put<DesafioCartaEstado>(
    `/progresion/miembros/${usuarioId}/cartas/${cartaNumero}/desafios/${encodeURIComponent(desafioCodigo)}?mazo=${encodeURIComponent(mazo)}`,
    payload,
  );
  return data;
}

export async function crearAccionPropiaCarta(
  usuarioId: number,
  cartaNumero: number,
  payload: { texto: string },
  mazo: MazoCartas = 'CAMINANTES',
): Promise<AccionPropiaCartaEstado> {
  const { data } = await api.post<AccionPropiaCartaEstado>(
    `/progresion/miembros/${usuarioId}/cartas/${cartaNumero}/acciones-propias?mazo=${encodeURIComponent(mazo)}`,
    payload,
  );
  return data;
}

export async function actualizarAccionPropiaCarta(
  usuarioId: number,
  accionId: number,
  payload: { texto?: string; cumplido?: boolean; validado?: boolean },
): Promise<AccionPropiaCartaEstado> {
  const { data } = await api.patch<AccionPropiaCartaEstado>(
    `/progresion/miembros/${usuarioId}/acciones-propias/${accionId}`,
    payload,
  );
  return data;
}

export async function eliminarAccionPropiaCarta(usuarioId: number, accionId: number) {
  const { data } = await api.delete(
    `/progresion/miembros/${usuarioId}/acciones-propias/${accionId}`,
  );
  return data;
}

// ---------------- Plan Personal Rover y Metas ----------------

export async function obtenerPlanRover(usuarioId: number): Promise<RespuestaPlanRover> {
  const { data } = await api.get<RespuestaPlanRover>(`/progresion/miembros/${usuarioId}/rover`);
  return data;
}

export async function actualizarPlanRover(
  usuarioId: number,
  payload: Partial<{
    visionFuturo: string | null;
    etapaActual: string;
    fechaCompromisoRover: string | null;
    fechaReflexionRuta: string | null;
    fechaPartida: string | null;
    notasReflexion: string | null;
  }>,
): Promise<PlanPersonalRoverEstado> {
  const { data } = await api.put<PlanPersonalRoverEstado>(
    `/progresion/miembros/${usuarioId}/rover/plan`,
    payload,
  );
  return data;
}

export async function crearMetaRover(
  usuarioId: number,
  payload: {
    ruta: string;
    competenciaCodigo?: string | null;
    titulo: string;
    acciones?: string | null;
    plazo?: string | null;
    recursos?: string | null;
  },
): Promise<MetaPlanPersonalEstado> {
  const { data } = await api.post<MetaPlanPersonalEstado>(
    `/progresion/miembros/${usuarioId}/rover/metas`,
    payload,
  );
  return data;
}

export async function actualizarMetaRover(
  usuarioId: number,
  metaId: number,
  payload: Partial<{
    ruta: string;
    titulo: string;
    acciones: string | null;
    plazo: string | null;
    recursos: string | null;
    estado: EstadoMetaRover;
    autoevaluacion: string | null;
    devolucionEducador: string | null;
    fechaLogro: string | null;
    validado: boolean;
  }>,
): Promise<MetaPlanPersonalEstado> {
  const { data } = await api.patch<MetaPlanPersonalEstado>(
    `/progresion/miembros/${usuarioId}/rover/metas/${metaId}`,
    payload,
  );
  return data;
}

export async function eliminarMetaRover(usuarioId: number, metaId: number) {
  const { data } = await api.delete(`/progresion/miembros/${usuarioId}/rover/metas/${metaId}`);
  return data;
}

// ---------------- Experiencias de Rama (Caminantes y Rovers) ----------------

export async function listarExperienciasRama(
  usuarioId: number,
  ramaCodigo?: RamaExperienciaCodigo,
): Promise<RespuestaExperienciasRama> {
  const qs = ramaCodigo ? `?ramaCodigo=${encodeURIComponent(ramaCodigo)}` : '';
  const { data } = await api.get<RespuestaExperienciasRama>(
    `/progresion/miembros/${usuarioId}/experiencias${qs}`,
  );
  return data;
}

export async function crearExperienciaRama(
  usuarioId: number,
  payload: {
    ramaCodigo: RamaExperienciaCodigo;
    tipo: string;
    campoAccion?: string | null;
    titulo: string;
    rol?: 'PARTICIPANTE' | 'LIDER';
    etapaProyecto?: string | null;
    fechaInicio?: string | null;
    fechaFin?: string | null;
    notas?: string | null;
  },
): Promise<ExperienciaRamaEstado> {
  const { data } = await api.post<ExperienciaRamaEstado>(
    `/progresion/miembros/${usuarioId}/experiencias`,
    payload,
  );
  return data;
}

export async function actualizarExperienciaRama(
  usuarioId: number,
  experienciaId: number,
  payload: Partial<{
    tipo: string;
    campoAccion: string | null;
    titulo: string;
    rol: 'PARTICIPANTE' | 'LIDER';
    etapaProyecto: string | null;
    fechaInicio: string | null;
    fechaFin: string | null;
    notas: string | null;
    validado: boolean;
  }>,
): Promise<ExperienciaRamaEstado> {
  const { data } = await api.patch<ExperienciaRamaEstado>(
    `/progresion/miembros/${usuarioId}/experiencias/${experienciaId}`,
    payload,
  );
  return data;
}

export async function eliminarExperienciaRama(usuarioId: number, experienciaId: number) {
  const { data } = await api.delete(
    `/progresion/miembros/${usuarioId}/experiencias/${experienciaId}`,
  );
  return data;
}

// ---------------- Insignias, Promesa, Especialidades y Reconocimientos ----------------

export async function listarInsigniasMiembro(
  usuarioId: number,
): Promise<RespuestaInsigniasMiembro> {
  const { data } = await api.get<RespuestaInsigniasMiembro>(
    `/progresion/miembros/${usuarioId}/insignias`,
  );
  return data;
}

export async function crearInsigniaMiembro(
  usuarioId: number,
  payload: {
    ramaId?: number | null;
    tipo: string;
    nombre: string;
    area?: string | null;
    fase?: string | null;
    personaExperta?: string | null;
    estadoEntrega?: EstadoEntregaInsignia;
    fechaEntrega?: string | null;
    observaciones?: string | null;
  },
): Promise<InsigniaMiembroEstado> {
  const { data } = await api.post<InsigniaMiembroEstado>(
    `/progresion/miembros/${usuarioId}/insignias`,
    payload,
  );
  return data;
}

export async function actualizarInsigniaMiembro(
  usuarioId: number,
  insigniaId: number,
  payload: Partial<{
    ramaId: number | null;
    tipo: string;
    nombre: string;
    area: string | null;
    fase: string | null;
    personaExperta: string | null;
    estadoEntrega: EstadoEntregaInsignia;
    fechaEntrega: string | null;
    observaciones: string | null;
  }>,
): Promise<InsigniaMiembroEstado> {
  const { data } = await api.patch<InsigniaMiembroEstado>(
    `/progresion/miembros/${usuarioId}/insignias/${insigniaId}`,
    payload,
  );
  return data;
}

export async function eliminarInsigniaMiembro(usuarioId: number, insigniaId: number) {
  const { data } = await api.delete(
    `/progresion/miembros/${usuarioId}/insignias/${insigniaId}`,
  );
  return data;
}

export async function crearInsigniasLote(payload: {
  usuariosIds: number[];
  ramaId?: number | null;
  tipo: string;
  nombre: string;
  area?: string | null;
  fase?: string | null;
  personaExperta?: string | null;
  estadoEntrega?: EstadoEntregaInsignia;
  fechaEntrega?: string | null;
  observaciones?: string | null;
}): Promise<{ creadas: number; omitidasDuplicadas: number; ids: number[] }> {
  const { data } = await api.post<{ creadas: number; omitidasDuplicadas: number; ids: number[] }>(
    '/progresion/insignias/lote',
    payload,
  );
  return data;
}

export async function listarCeremoniasPendientes(
  unidadId?: number,
): Promise<RespuestaCeremoniasPendientes> {
  const { data } = await api.get<RespuestaCeremoniasPendientes>('/progresion/ceremonias/pendientes', {
    params: unidadId ? { unidadId } : undefined,
  });
  return data;
}

export async function entregarInsigniasLote(payload: {
  insigniasIds: number[];
  fechaEntrega?: string | null;
}): Promise<{ entregadas: number; omitidas: number; fechaEntrega: string | null }> {
  const { data } = await api.post<{
    entregadas: number;
    omitidas: number;
    fechaEntrega: string | null;
  }>('/progresion/ceremonias/entregar-lote', payload);
  return data;
}

export async function actualizarHitoLote(payload: {
  usuariosIds: number[];
  hitoId: number;
  estado: EstadoHitoProgreso;
  fechaLogro?: string | null;
  observaciones?: string | null;
}): Promise<{ actualizados: number; estado: EstadoHitoProgreso }> {
  const { data } = await api.post<{ actualizados: number; estado: EstadoHitoProgreso }>(
    '/progresion/hitos/lote',
    payload,
  );
  return data;
}

export function invalidarProgresionQueries(queryClient: QueryClient, usuarioId?: number) {
  void queryClient.invalidateQueries({ queryKey: ['progresion-catalogo'] });
  void queryClient.invalidateQueries({ queryKey: ['progresion-panel'] });
  void queryClient.invalidateQueries({ queryKey: ['progresion-pendientes-detalle'] });
  void queryClient.invalidateQueries({ queryKey: ['progresion-ceremonias-pendientes'] });
  if (usuarioId) {
    void queryClient.invalidateQueries({ queryKey: ['progresion-miembro', usuarioId] });
    void queryClient.invalidateQueries({ queryKey: ['progresion-cartas', usuarioId] });
    void queryClient.invalidateQueries({ queryKey: ['progresion-rover', usuarioId] });
    void queryClient.invalidateQueries({ queryKey: ['progresion-experiencias', usuarioId] });
    void queryClient.invalidateQueries({ queryKey: ['progresion-insignias', usuarioId] });
  } else {
    void queryClient.invalidateQueries({ queryKey: ['progresion-miembro'] });
    void queryClient.invalidateQueries({ queryKey: ['progresion-cartas'] });
    void queryClient.invalidateQueries({ queryKey: ['progresion-rover'] });
    void queryClient.invalidateQueries({ queryKey: ['progresion-experiencias'] });
    void queryClient.invalidateQueries({ queryKey: ['progresion-insignias'] });
  }
}
