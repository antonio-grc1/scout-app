import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  FileText,
  UserCheck,
  RefreshCw,
  ShieldAlert,
  Info,
} from 'lucide-react';
import { api } from '../api/client';
import { useModalOverlay } from '../hooks/useModalOverlay';
import { useAuthStore } from '../store/authStore';
import { formatearFecha, traducirErrorAmigable } from '../lib/formatters';
import { filtrarRolesAsignablesPorAlcance } from '../lib/permisos';
import {
  construirPayloadActualizacionMiembro,
  construirPayloadAltaMiembro,
  construirPlantillaImportacion,
  ordenarFilasParaImportacion,
  parsearFilasImportacion,
  resumirGruposDetectados,
  tieneAlgunDatoFijoParaImportar,
  type FilaImportada,
  type ModoPlantillaImportacion,
} from '../lib/importacionMiembros';
import { exportarAExcel, exportarACSV } from '../utils/exportadorPlanillas';

export { construirPayloadActualizacionMiembro, type FilaImportada };

export interface ModalImportarMiembrosProps {
  abierto: boolean;
  embedded?: boolean;
  /** Avisa al contenedor (Drawer) cuando hay una importación en curso para bloquear el cierre */
  onOcupadoChange?: (ocupado: boolean) => void;
  onCerrar: () => void;
  onImportado: () => void;
  unidadesDisponibles: any[];
  rolesDisponibles: any[];
  miembrosExistentes: any[];
}

export const ModalImportarMiembros: React.FC<ModalImportarMiembrosProps> = ({
  abierto,
  embedded = false,
  onOcupadoChange,
  onCerrar,
  onImportado,
  unidadesDisponibles,
  rolesDisponibles,
  miembrosExistentes,
}) => {
  const { tienePermisoGlobal, obtenerUnidadesConPermiso, asignaciones } = useAuthStore();
  const esGlobal = tienePermisoGlobal('padron.editar');
  const unidadesCrearIds = useMemo(
    () => obtenerUnidadesConPermiso('padron.editar'),
    [obtenerUnidadesConPermiso, asignaciones],
  );
  const esGlobalLegajos = tienePermisoGlobal('legajos.editar');
  const unidadesLegajosIds = useMemo(
    () => obtenerUnidadesConPermiso('legajos.editar'),
    [obtenerUnidadesConPermiso, asignaciones],
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [modoPlantilla, setModoPlantilla] = useState<ModoPlantillaImportacion>('completa');
  const [archivoNombre, setArchivoNombre] = useState<string | null>(null);
  const [filasParseadas, setFilasParseadas] = useState<FilaImportada[]>([]);
  const [procesandoArchivo, setProcesandoArchivo] = useState(false);
  const [errorGlobal, setErrorGlobal] = useState<string | null>(null);

  // Asignación por defecto para filas que no especifiquen Categoría, Rama o Rol en la planilla
  const [unidadId, setUnidadId] = useState<number | ''>('');
  const [rolId, setRolId] = useState<number | ''>('');
  const [tipoMiembro, setTipoMiembro] = useState<'PROTAGONISTA' | 'EDUCADOR'>('PROTAGONISTA');

  // Opción ante DNIs existentes: actualizar info o no
  const [actualizarExistentes, setActualizarExistentes] = useState(false);

  // Estado de importación
  const [ejecutando, setEjecutando] = useState(false);
  useEffect(() => {
    onOcupadoChange?.(ejecutando);
    return () => onOcupadoChange?.(false);
  }, [ejecutando, onOcupadoChange]);
  const [progreso, setProgreso] = useState({ actual: 0, total: 0 });
  const [resumenFin, setResumenFin] = useState<{
    creados: number;
    actualizados: number;
    omitidos: number;
    errores: { fila: FilaImportada; mensaje: string }[];
    clavesGeneradas: { dni: string; nombre: string; apellido: string; claveTemporal: string }[];
  } | null>(null);

  const { backdropProps, contentProps } = useModalOverlay({
    abierto: !embedded && abierto,
    onCerrar: () => {
      if (!ejecutando) {
        limpiarEstado();
        onCerrar();
      }
    },
    bloqueado: ejecutando,
  });

  const limpiarEstado = () => {
    setArchivoNombre(null);
    setFilasParseadas([]);
    setProcesandoArchivo(false);
    setErrorGlobal(null);
    setUnidadId('');
    setRolId('');
    setTipoMiembro('PROTAGONISTA');
    setActualizarExistentes(false);
    setEjecutando(false);
    setProgreso({ actual: 0, total: 0 });
    setResumenFin(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const unidadesPermitidas = useMemo(
    () =>
      esGlobal
        ? unidadesDisponibles
        : unidadesDisponibles.filter((u) => unidadesCrearIds.includes(u.id)),
    [unidadesDisponibles, esGlobal, unidadesCrearIds],
  );

  const rolesPermitidos = useMemo(
    () => filtrarRolesAsignablesPorAlcance(rolesDisponibles, unidadesPermitidas, esGlobal, asignaciones),
    [rolesDisponibles, unidadesPermitidas, esGlobal, asignaciones],
  );

  const rolesFiltrados = rolesPermitidos;

  const puedeCargarSaludEnUnidad = (uId?: number): boolean => {
    if (esGlobalLegajos) return true;
    if (uId == null) return false;
    return unidadesLegajosIds.includes(uId);
  };

  const handleCambioUnidad = (nuevaUnidadId: number | '') => {
    setUnidadId(nuevaUnidadId);
  };

  useEffect(() => {
    if (!abierto) return;
    if (!esGlobal && unidadesPermitidas.length === 1 && !unidadId) {
      setUnidadId(unidadesPermitidas[0].id);
    } else if (unidadId && !unidadesPermitidas.some((u) => u.id === Number(unidadId))) {
      setUnidadId('');
    }
    if (!esGlobal && tipoMiembro === 'EDUCADOR') {
      setTipoMiembro('PROTAGONISTA');
    }
  }, [abierto, esGlobal, unidadesPermitidas, unidadId, tipoMiembro]);

  // Procesamiento del archivo cargado
  const handleSeleccionarArchivo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    if (!archivo) return;

    setArchivoNombre(archivo.name);
    setProcesandoArchivo(true);
    setErrorGlobal(null);
    setResumenFin(null);

    try {
      const XLSX = await import('xlsx');
      const buffer = await archivo.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });

      if (workbook.SheetNames.length === 0) {
        throw new Error('El archivo no contiene ninguna hoja de cálculo.');
      }

      const primeraHoja = workbook.Sheets[workbook.SheetNames[0]];
      const filasCrudas: Record<string, any>[] = XLSX.utils.sheet_to_json(primeraHoja, {
        defval: '',
      });

      if (filasCrudas.length === 0) {
        throw new Error('La hoja seleccionada está vacía.');
      }

      const resultado = parsearFilasImportacion(filasCrudas, {
        miembrosExistentes,
        unidadesPermitidas,
        rolesPermitidos,
        esGlobal,
      });

      if (resultado.length === 0) {
        throw new Error('No se encontraron filas con datos en la hoja seleccionada.');
      }

      setFilasParseadas(resultado);
    } catch (err: any) {
      setErrorGlobal(err.message || 'Error al procesar la hoja de cálculo.');
      setFilasParseadas([]);
    } finally {
      setProcesandoArchivo(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Contadores reactivos
  const totalValidosNuevos = useMemo(
    () => filasParseadas.filter((f) => f.estado === 'VALIDO_NUEVO').length,
    [filasParseadas],
  );
  const totalExistentes = useMemo(
    () => filasParseadas.filter((f) => f.estado === 'VALIDO_EXISTENTE').length,
    [filasParseadas],
  );
  const totalErrores = useMemo(
    () => filasParseadas.filter((f) => f.estado === 'ERROR').length,
    [filasParseadas],
  );
  const necesitaUnidadDefecto = useMemo(
    () => filasParseadas.some((f) => f.estado === 'VALIDO_NUEVO' && !f.unidadId),
    [filasParseadas],
  );
  const necesitaRolDefecto = useMemo(
    () => filasParseadas.some((f) => f.estado === 'VALIDO_NUEVO' && !f.rolId),
    [filasParseadas],
  );
  const gruposDetectados = useMemo(
    () => resumirGruposDetectados(filasParseadas),
    [filasParseadas],
  );
  const filasConSaludSinPermiso = useMemo(() => {
    return filasParseadas.filter((f) => {
      if (!f.tieneDatosSalud) return false;
      if (f.estado === 'VALIDO_NUEVO') {
        const uDestino = f.unidadId ?? (unidadId ? Number(unidadId) : undefined);
        if (uDestino != null) return !puedeCargarSaludEnUnidad(uDestino);
        return !esGlobalLegajos && unidadesLegajosIds.length === 0;
      }
      if (f.estado === 'VALIDO_EXISTENTE' && actualizarExistentes) {
        if (f.unidadesExistentesIds && f.unidadesExistentesIds.length > 0) {
          return !f.unidadesExistentesIds.some((id) => puedeCargarSaludEnUnidad(id));
        }
        return !esGlobalLegajos;
      }
      return false;
    }).length;
  }, [filasParseadas, unidadId, actualizarExistentes, esGlobalLegajos, unidadesLegajosIds]);

  // Descarga de plantillas de ejemplo
  const handleDescargarPlantilla = async (tipo: 'xlsx' | 'csv') => {
    const { columnas, filas, hojaGuia } = construirPlantillaImportacion({
      modo: modoPlantilla,
      unidadesPermitidas,
      rolesPermitidos,
    });
    const sufijo = modoPlantilla === 'completa' ? 'Completa' : 'Basica';
    const nombreArchivo = `Plantilla_Importar_Miembros_Scout_${sufijo}`;

    if (tipo === 'xlsx') {
      await exportarAExcel({
        nombreArchivo,
        nombreHoja: 'Miembros',
        columnas,
        filas,
        hojasExtra: hojaGuia ? [hojaGuia] : undefined,
      });
    } else {
      exportarACSV({
        nombreArchivo,
        columnas,
        filas,
      });
    }
  };

  // Ejecución de la importación
  const handleConfirmarImportacion = async () => {
    if (necesitaRolDefecto && !rolId) {
      setErrorGlobal(
        'Debes seleccionar un Rol por defecto para las filas que no lo incluyan en la planilla.',
      );
      return;
    }
    if (necesitaUnidadDefecto && !unidadId) {
      setErrorGlobal(
        'Debes seleccionar una Rama / Sección por defecto para las filas que no la incluyan en la planilla.',
      );
      return;
    }

    setEjecutando(true);
    setErrorGlobal(null);

    const aProcesarRaw = filasParseadas.filter(
      (f) => f.estado === 'VALIDO_NUEVO' || (f.estado === 'VALIDO_EXISTENTE' && actualizarExistentes),
    );
    const aProcesar = ordenarFilasParaImportacion(aProcesarRaw);

    setProgreso({ actual: 0, total: aProcesar.length });

    let creados = 0;
    let actualizados = 0;
    const omitidos = filasParseadas.filter(
      (f) => f.estado === 'VALIDO_EXISTENTE' && !actualizarExistentes,
    ).length;
    const errores: { fila: FilaImportada; mensaje: string }[] = [];
    const clavesGeneradas: { dni: string; nombre: string; apellido: string; claveTemporal: string }[] = [];

    for (let i = 0; i < aProcesar.length; i++) {
      const { fila: f, hermanoDniEfectivo } = aProcesar[i];
      setProgreso({ actual: i + 1, total: aProcesar.length });

      try {
        if (f.estado === 'VALIDO_NUEVO') {
          const uDestino = f.unidadId ?? (unidadId ? Number(unidadId) : undefined);
          const incluirSalud = puedeCargarSaludEnUnidad(uDestino);
          const payloadAlta = construirPayloadAltaMiembro(f, {
            tipoMiembroDefecto: tipoMiembro,
            unidadIdDefecto: unidadId,
            rolIdDefecto: rolId,
            incluirSalud,
            hermanoDniEfectivo,
          });

          const resAlta = await api.post('/miembros', payloadAlta);
          creados++;
          if (resAlta.data?.claveTemporal) {
            clavesGeneradas.push({
              dni: f.dni,
              nombre: f.nombre,
              apellido: f.apellido,
              claveTemporal: resAlta.data.claveTemporal,
            });
          }

          if (f.notaInterna && resAlta.data?.id) {
            try {
              await api.post(`/miembros/${resAlta.data.id}/notas`, {
                contenido: f.notaInterna,
              });
            } catch (errNota: any) {
              errores.push({
                fila: f,
                mensaje: `El miembro fue creado, pero no se pudo guardar la nota interna: ${traducirErrorAmigable(errNota, 'Error al guardar la nota.')}`,
              });
            }
          }
        } else if (f.estado === 'VALIDO_EXISTENTE' && actualizarExistentes && f.miembroExistenteId) {
          const incluirSalud =
            f.unidadesExistentesIds && f.unidadesExistentesIds.length > 0
              ? f.unidadesExistentesIds.some((id) => puedeCargarSaludEnUnidad(id))
              : esGlobalLegajos;
          let datosFijosBase = f.datosFijosExistentes;
          if (tieneAlgunDatoFijoParaImportar(f, incluirSalud) && datosFijosBase === undefined) {
            const resMiembro = await api.get(`/miembros/${f.miembroExistenteId}`);
            datosFijosBase = resMiembro.data?.datosFijosJson ?? null;
          }
          await api.patch(
            `/miembros/${f.miembroExistenteId}`,
            construirPayloadActualizacionMiembro(f, datosFijosBase, { incluirSalud }),
          );
          actualizados++;
        }
      } catch (err: any) {
        // Un DNI que existe en una sección fuera del alcance no figura en la lista local, se marca
        // "Nuevo" y el alta choca con el índice único (409): explicarlo en lugar de "ya existe".
        const fueraDeAlcance = f.estado === 'VALIDO_NUEVO' && err?.response?.status === 409;
        errores.push({
          fila: f,
          mensaje: fueraDeAlcance
            ? `El DNI ${f.dni} ya está registrado en una sección fuera de tu alcance. Pedile a la jefatura del grupo que lo incorpore.`
            : traducirErrorAmigable(err, 'No se pudo guardar este registro.'),
        });
      }
    }

    setEjecutando(false);
    setResumenFin({ creados, actualizados, omitidos, errores, clavesGeneradas });
    onImportado();
  };

  if (!abierto) return null;

  const renderWrapper = (children: React.ReactNode) => {
    if (embedded) {
      return <div className="space-y-4 text-xs">{children}</div>;
    }

    return (
      <div
        {...backdropProps}
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs motion-safe:animate-in motion-safe:fade-in motion-reduce:animate-none"
      >
        <div
          {...contentProps}
          className="relative w-full max-w-4xl bg-surface border border-rule rounded-2xl shadow-xl flex flex-col max-h-[92dvh] overflow-hidden"
        >
          {/* Header */}
          <div className="px-5 py-4 border-b border-rule flex items-center justify-between gap-3 bg-paper-2 shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-brand/15 text-brand flex items-center justify-center shrink-0">
                <Upload className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-extrabold text-ink leading-tight">
                  Importar miembros desde hoja de cálculo
                </h2>
                <p className="text-[13px] text-ink-muted">
                  Carga un archivo Excel (.xlsx) o CSV con todos los datos del miembro
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={ejecutando}
              onClick={() => {
                limpiarEstado();
                onCerrar();
              }}
              aria-label="Cerrar modal"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1.5 text-ink-muted hover:text-ink hover:bg-paper-3 rounded-xl transition cursor-pointer disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {children}
        </div>
      </div>
    );
  };

  const puedeImportar =
    !ejecutando &&
    filasParseadas.length > 0 &&
    (!necesitaRolDefecto || Boolean(rolId)) &&
    (!necesitaUnidadDefecto || Boolean(unidadId)) &&
    (totalValidosNuevos > 0 || (actualizarExistentes && totalExistentes > 0));

  return renderWrapper(
    <>
      {/* Cuerpo con scroll */}
      <div className={embedded ? 'space-y-5 text-[13px]' : 'p-5 sm:p-6 space-y-5 overflow-y-auto flex-1 min-h-0 overscroll-contain text-[13px]'}>
          {errorGlobal && (
            <div role="alert" className="p-3.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 rounded-xl flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorGlobal}</span>
            </div>
          )}

          {/* Resumen de éxito al finalizar */}
          {resumenFin ? (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 rounded-2xl space-y-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="font-extrabold text-[15px]">
                    ¡Proceso de importación finalizado!
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 pt-2 text-center text-xs">
                  <div className="p-2.5 bg-surface rounded-xl border border-rule">
                    <span className="block font-black text-xl text-emerald-600">
                      {resumenFin.creados}
                    </span>
                    <span className="text-xs text-ink-muted font-semibold">Nuevos creados</span>
                  </div>
                  <div className="p-2.5 bg-surface rounded-xl border border-rule">
                    <span className="block font-black text-xl text-blue-600">
                      {resumenFin.actualizados}
                    </span>
                    <span className="text-xs text-ink-muted font-semibold">Actualizados</span>
                  </div>
                  <div className="p-2.5 bg-surface rounded-xl border border-rule">
                    <span className="block font-black text-xl text-ink-muted">
                      {resumenFin.omitidos}
                    </span>
                    <span className="text-xs text-ink-muted font-semibold">Omitidos</span>
                  </div>
                </div>
              </div>

              {resumenFin.clavesGeneradas.length > 0 && (
                <div className="p-3.5 bg-paper-2 border border-rule rounded-2xl space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-ink">
                      Contraseñas temporales generadas ({resumenFin.clavesGeneradas.length}):
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        exportarACSV({
                          nombreArchivo: 'contrasenas-temporales-alta',
                          columnas: [
                            { header: 'DNI', clave: 'dni' },
                            { header: 'Apellido', clave: 'apellido' },
                            { header: 'Nombre', clave: 'nombre' },
                            { header: 'Contraseña temporal', clave: 'claveTemporal' },
                          ],
                          filas: resumenFin.clavesGeneradas,
                        })
                      }
                      className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-rule bg-surface hover:bg-paper-3 text-ink font-bold text-xs cursor-pointer"
                    >
                      Descargar CSV de contraseñas
                    </button>
                  </div>
                  <div className="max-h-44 overflow-y-auto rounded-xl border border-rule bg-surface">
                    <table className="w-full text-left text-[13px]">
                      <thead className="bg-paper-2 text-ink-muted border-b border-rule sticky top-0 text-xs">
                        <tr>
                          <th className="py-2 px-3">DNI</th>
                          <th className="py-2 px-3">Miembro</th>
                          <th className="py-2 px-3">Contraseña temporal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rule">
                        {resumenFin.clavesGeneradas.map((c) => (
                          <tr key={c.dni}>
                            <td className="py-2 px-3 font-semibold text-ink">{c.dni}</td>
                            <td className="py-2 px-3 text-ink-2">
                              {c.apellido}, {c.nombre}
                            </td>
                            <td className="py-2 px-3 font-mono font-bold text-ink select-all">
                              {c.claveTemporal}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {resumenFin.errores.length > 0 && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-2xl space-y-2">
                  <span className="font-bold text-rose-700 dark:text-rose-300 block">
                    Observaciones ({resumenFin.errores.length}):
                  </span>
                  <ul className="space-y-1 max-h-36 overflow-y-auto text-ink-2 pl-2">
                    {resumenFin.errores.map((err, i) => (
                      <li key={i} className="list-disc list-inside">
                        <strong>DNI {err.fila.dni}</strong> ({err.fila.apellido}, {err.fila.nombre}):{' '}
                        {err.mensaje}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Sección 1: Carga del Archivo y Descarga de Plantilla */}
              <div className="space-y-2.5">
                <div className="flex flex-col gap-2">
                  <label className="font-bold text-ink">
                    1. Seleccioná o arrastrá el archivo de la planilla:
                  </label>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl bg-paper-2 border border-rule">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs text-ink-muted font-semibold mr-1">
                        Plantilla modelo:
                      </span>
                      <div
                        role="group"
                        aria-label="Tipo de plantilla"
                        className="inline-flex rounded-lg bg-surface border border-rule p-0.5"
                      >
                        <button
                          type="button"
                          aria-pressed={modoPlantilla === 'completa'}
                          onClick={() => setModoPlantilla('completa')}
                          className={`px-2.5 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                            modoPlantilla === 'completa'
                              ? 'bg-brand text-brand-contrast'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          Completa (todos los datos)
                        </button>
                        <button
                          type="button"
                          aria-pressed={modoPlantilla === 'basica'}
                          onClick={() => setModoPlantilla('basica')}
                          className={`px-2.5 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                            modoPlantilla === 'basica'
                              ? 'bg-brand text-brand-contrast'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          Básica (esenciales)
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => handleDescargarPlantilla('xlsx')}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg border border-rule bg-surface hover:bg-paper-3 text-ink text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Excel (.xlsx)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDescargarPlantilla('csv')}
                        className="min-h-[36px] px-2.5 py-1 rounded-lg border border-rule bg-surface hover:bg-paper-3 text-ink text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
                      >
                        <FileText className="w-3.5 h-3.5 text-blue-600" />
                        <span>CSV (.csv)</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* <label>: el selector de archivo es accesible por teclado (Tab + Enter/Espacio) y el click nativo abre el diálogo */}
                <label
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const input = fileInputRef.current;
                    if (!input || e.dataTransfer.files.length === 0) return;
                    input.files = e.dataTransfer.files;
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                  }}
                  className="border-2 border-dashed border-rule hover:border-brand/60 focus-within:border-brand focus-within:ring-2 focus-within:ring-brand-ink/40 rounded-2xl p-6 text-center bg-paper-2 hover:bg-paper-3/60 transition cursor-pointer flex flex-col items-center justify-center gap-2.5"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx, .xls, .csv"
                    onChange={handleSeleccionarArchivo}
                    className="sr-only"
                  />
                  {procesandoArchivo ? (
                    <div className="flex items-center gap-2 text-brand font-bold py-2">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      <span>Leyendo y analizando archivo...</span>
                    </div>
                  ) : archivoNombre ? (
                    <div className="flex items-center gap-2 text-ink font-bold">
                      <FileSpreadsheet className="w-6 h-6 text-emerald-600" />
                      <span className="text-sm truncate max-w-md">{archivoNombre}</span>
                      <span className="text-xs px-2 py-0.5 rounded-md bg-brand/10 text-brand">
                        Cambiar
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="w-12 h-12 rounded-2xl bg-brand/10 text-brand flex items-center justify-center">
                        <Upload className="w-6 h-6" />
                      </div>
                      <div>
                        <span className="font-bold text-ink block text-sm sm:text-[15px]">
                          Tocá acá o arrastrá tu archivo Excel o CSV
                        </span>
                        <span className="text-ink-muted text-xs block mt-1">
                          Solo <strong>DNI, Apellido, Nombre y Fecha de nacimiento</strong> son obligatorias. Todas las demás (rama, rol, familia, hermanos, escolaridad, obra social, salud y notas) son opcionales.
                        </span>
                      </div>
                    </>
                  )}
                </label>
              </div>

              {/* Sección 2: Asignación por defecto (para filas que no lo incluyan en la planilla) */}
              <div className="p-4 rounded-2xl bg-paper-2 border border-rule space-y-3">
                <div>
                  <label className="font-bold text-ink block">
                    2. Valores por defecto del lote:
                  </label>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Se aplican a las filas que no traigan las columnas Categoría, Rama / sección o Rol en la planilla.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[13px] font-bold text-ink-muted block mb-1.5">
                      Categoría por defecto:
                    </label>
                    <select
                      value={tipoMiembro}
                      onChange={(e) =>
                        setTipoMiembro(e.target.value as 'PROTAGONISTA' | 'EDUCADOR')
                      }
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-rule bg-surface text-ink text-sm font-semibold focus:border-brand outline-none cursor-pointer"
                    >
                      <option value="PROTAGONISTA">Protagonista / beneficiario</option>
                      {esGlobal && <option value="EDUCADOR">Educador / adulto</option>}
                    </select>
                  </div>

                  <div>
                    <label className="text-[13px] font-bold text-ink-muted block mb-1.5">
                      Rama / sección por defecto:
                    </label>
                    <select
                      value={unidadId}
                      onChange={(e) => handleCambioUnidad(Number(e.target.value) || '')}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-rule bg-surface text-ink text-sm font-semibold focus:border-brand outline-none cursor-pointer"
                    >
                      {(esGlobal || unidadesPermitidas.length !== 1) && (
                        <option value="">
                          {filasParseadas.length === 0 || necesitaUnidadDefecto
                            ? '-- Seleccionar rama / sección --'
                            : '-- Opcional (ya viene en la planilla) --'}
                        </option>
                      )}
                      {unidadesPermitidas.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.nombre}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[13px] font-bold text-ink-muted block mb-1.5">
                      Rol / permisos por defecto:
                    </label>
                    <select
                      value={rolId}
                      onChange={(e) => setRolId(Number(e.target.value) || '')}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-rule bg-surface text-ink text-sm font-semibold focus:border-brand outline-none cursor-pointer"
                    >
                      <option value="">
                        {filasParseadas.length === 0 || necesitaRolDefecto
                          ? '-- Seleccionar rol --'
                          : '-- Opcional (ya viene en la planilla) --'}
                      </option>
                      {rolesFiltrados.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Sección 3: Previsualización y Manejo de Conflictos de DNI */}
              {filasParseadas.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-ink">
                      3. Previsualización de los datos ({filasParseadas.length} filas):
                    </span>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-md font-bold text-xs bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300">
                        {totalValidosNuevos} Nuevos
                      </span>
                      {totalExistentes > 0 && (
                        <span className="px-2.5 py-0.5 rounded-md font-bold text-xs bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                          {totalExistentes} Ya Registrados
                        </span>
                      )}
                      {totalErrores > 0 && (
                        <span className="px-2.5 py-0.5 rounded-md font-bold text-xs bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300">
                          {totalErrores} Con Errores
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Resumen de grupos de datos adicionales detectados */}
                  {gruposDetectados.length > 0 && (
                    <div className="p-2.5 bg-paper-2 border border-rule rounded-xl flex items-center gap-2 flex-wrap text-xs">
                      <span className="inline-flex items-center gap-1 font-bold text-ink-muted shrink-0">
                        <Info className="w-3.5 h-3.5 text-brand" />
                        Datos detectados:
                      </span>
                      {gruposDetectados.map((grupo) => (
                        <span
                          key={grupo}
                          className="px-2 py-0.5 rounded-md bg-surface border border-rule font-semibold text-ink-2"
                        >
                          {grupo}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Aviso de permisos de salud */}
                  {filasConSaludSinPermiso > 0 && (
                    <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80 rounded-xl flex items-start gap-2.5 text-xs">
                      <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <span className="text-amber-900 dark:text-amber-200">
                        <strong>{filasConSaludSinPermiso} fila(s)</strong> incluyen datos de salud
                        (grupo sanguíneo, dieta, alergias, medicación, enfermedades u observaciones médicas).
                        Como no tenés permiso para editar legajos en esas secciones, esos campos se omitirán y se importará el resto normalmente.
                      </span>
                    </div>
                  )}

                  {/* Banner interactivo si hay DNIs existentes */}
                  {totalExistentes > 0 && (
                    <div className="p-3.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/80 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-bold text-amber-900 dark:text-amber-200 block text-[13px]">
                            Se encontraron {totalExistentes} personas cuyo DNI ya existe en el grupo.
                          </span>
                          <span className="text-xs text-amber-800/80 dark:text-amber-300/80 block mt-0.5">
                            Podés actualizar los campos completos de la planilla (contacto, domicilio, familia, escolaridad, cobertura y salud si tenés permiso). Las celdas vacías nunca borran datos existentes.
                          </span>
                        </div>
                      </div>

                      <label className="flex items-center gap-2 cursor-pointer select-none bg-surface px-3.5 py-2 rounded-xl border border-rule shrink-0">
                        <input
                          type="checkbox"
                          checked={actualizarExistentes}
                          onChange={(e) => setActualizarExistentes(e.target.checked)}
                          className="w-4 h-4 rounded accent-brand cursor-pointer"
                        />
                        <span className="text-[13px] font-bold text-ink">
                          Actualizar existentes
                        </span>
                      </label>
                    </div>
                  )}

                  {/* Tabla de previsualización */}
                  <div className="max-h-64 overflow-auto rounded-xl border border-rule bg-surface">
                    <table className="w-full text-left text-[13px] min-w-[680px]">
                      <thead className="bg-paper-2 text-ink-muted border-b border-rule sticky top-0 text-xs font-bold">
                        <tr>
                          <th className="py-2.5 px-3">Estado</th>
                          <th className="py-2.5 px-3">DNI</th>
                          <th className="py-2.5 px-3">Nombre y apellido</th>
                          <th className="py-2.5 px-3">Fecha nac.</th>
                          <th className="py-2.5 px-3">Destino</th>
                          <th className="py-2.5 px-3">Datos cargados</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rule">
                        {filasParseadas.map((f) => {
                          const extras = f.resumenExtras ?? [];
                          const extrasVisibles = extras.slice(0, 3);
                          const extrasRestantes = extras.length - extrasVisibles.length;
                          const tieneDestinoEnFila = Boolean(
                            f.unidadNombre || f.rolNombre || f.tipoMiembro,
                          );
                          const textoDestino = [
                            f.unidadNombre,
                            f.rolNombre,
                            f.tipoMiembro === 'EDUCADOR'
                              ? 'Educador'
                              : f.tipoMiembro === 'PROTAGONISTA'
                              ? 'Protagonista'
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ');

                          return (
                            <tr
                              key={f.idTemporal}
                              className={
                                f.estado === 'ERROR'
                                  ? 'bg-rose-50/50 dark:bg-rose-950/20'
                                  : f.estado === 'VALIDO_EXISTENTE'
                                  ? 'bg-amber-50/50 dark:bg-amber-950/20'
                                  : 'hover:bg-paper-2 transition-colors'
                              }
                            >
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                {f.estado === 'VALIDO_NUEVO' && (
                                  <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    <span>Nuevo</span>
                                  </span>
                                )}
                                {f.estado === 'VALIDO_EXISTENTE' && (
                                  <span
                                    className="inline-flex items-center gap-1 text-xs font-bold text-amber-600"
                                    title={`Ya registrado: ${f.nombreExistente}`}
                                  >
                                    <UserCheck className="w-3.5 h-3.5" />
                                    <span>{actualizarExistentes ? 'Se actualizará' : 'Se omitirá'}</span>
                                  </span>
                                )}
                                {f.estado === 'ERROR' && (
                                  <span
                                    className="inline-flex items-center gap-1 text-xs font-bold text-rose-600"
                                    title={f.motivoError}
                                  >
                                    <AlertCircle className="w-3.5 h-3.5" />
                                    <span>Error</span>
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-ink whitespace-nowrap">
                                {f.dni}
                              </td>
                              <td className="py-2.5 px-3 text-ink">
                                {f.apellido || f.nombre ? `${f.apellido}, ${f.nombre}` : '-'}
                                {f.motivoError && (
                                  <span className="block text-xs text-rose-600 font-medium mt-0.5">
                                    {f.motivoError}
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-ink-2 whitespace-nowrap">
                                {f.fechaNacimiento ? formatearFecha(f.fechaNacimiento) : '-'}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                {tieneDestinoEnFila ? (
                                  <span
                                    title={textoDestino}
                                    className="inline-block px-2 py-0.5 rounded-md bg-brand/10 text-brand text-xs font-semibold max-w-[170px] truncate"
                                  >
                                    {textoDestino}
                                  </span>
                                ) : (
                                  <span className="text-xs text-ink-muted font-medium">Lote</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3">
                                {extras.length > 0 ? (
                                  <div className="flex items-center gap-1 flex-wrap" title={extras.join(', ')}>
                                    {extrasVisibles.map((tag) => (
                                      <span
                                        key={tag}
                                        className="px-1.5 py-0.5 rounded bg-paper-2 border border-rule text-[11px] font-semibold text-ink-2 whitespace-nowrap"
                                      >
                                        {tag}
                                      </span>
                                    ))}
                                    {extrasRestantes > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-paper-3 text-[11px] font-bold text-ink-muted whitespace-nowrap">
                                        +{extrasRestantes}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-xs text-ink-muted">Solo básicos</span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

          {/* Barra de Progreso en ejecución */}
          {ejecutando && (
            <div className="p-4 bg-paper-2 rounded-2xl border border-rule space-y-2">
              <div className="flex items-center justify-between text-[13px] font-bold text-ink">
                <span className="flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-brand" />
                  <span>Importando miembros al padrón...</span>
                </span>
                <span>
                  {progreso.actual} de {progreso.total}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Progreso de importación"
                aria-valuemin={0}
                aria-valuemax={progreso.total}
                aria-valuenow={progreso.actual}
                className="w-full h-2 rounded-full bg-paper-3 overflow-hidden"
              >
                <div
                  className="h-full bg-brand transition-all duration-200"
                  style={{
                    width: `${progreso.total > 0 ? (progreso.actual / progreso.total) * 100 : 0}%`,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className={
            embedded
              ? 'pt-4 border-t border-rule flex items-center justify-end gap-2.5'
              : 'p-4 border-t border-rule flex items-center justify-end gap-2.5 bg-paper-2 shrink-0'
          }
        >
          {resumenFin ? (
            <button
              type="button"
              onClick={() => {
                limpiarEstado();
                onCerrar();
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-brand text-brand-contrast font-bold text-sm hover:opacity-95 transition cursor-pointer"
            >
              Cerrar y ver padrón
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={ejecutando}
                onClick={() => {
                  limpiarEstado();
                  onCerrar();
                }}
                className="s-btn-ghost min-h-[38px] [@media(pointer:coarse)]:min-h-[44px] px-4 py-2 rounded-[11px] text-sm cursor-pointer disabled:opacity-45"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!puedeImportar}
                onClick={handleConfirmarImportacion}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-brand text-brand-contrast font-bold text-sm hover:opacity-95 transition cursor-pointer disabled:opacity-50 disabled:pointer-events-none flex items-center gap-2"
              >
                {ejecutando ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Importando...</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    <span>
                      Importar{' '}
                      {totalValidosNuevos + (actualizarExistentes ? totalExistentes : 0)}{' '}
                      Personas
                    </span>
                  </>
                )}
              </button>
            </>
          )}
        </div>
    </>,
  );
};
