import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ExternalLink,
  FileDown,
  HeartPulse,
  Phone,
  Pill,
  Utensils,
} from 'lucide-react';
import { useCapabilities } from '../../core/capabilities';
import { extraerInfoMedicaMiembro } from '../../lib/alertasMedicas';
import { traducirErrorAmigable } from '../../lib/formatters';
import type { CampamentoDetalleResponse } from '../../services/campamentos.service';
import { useToastStore } from '../../store/toastStore';
import { descargarCarpetaEmergenciaPdf } from '../../utils/carpetaEmergenciaPdf';
import { Button } from '../ui';

export interface PanelSaludCampamentoProps {
  detalle: CampamentoDetalleResponse;
  onCerrarDrawer: () => void;
}

export const PanelSaludCampamento: React.FC<PanelSaludCampamentoProps> = ({
  detalle,
  onCerrarDrawer,
}) => {
  const caps = useCapabilities();
  const mostrarToast = useToastStore((s) => s.mostrarToast);
  const [descargandoPdf, setDescargandoPdf] = useState(false);

  const confirmados = useMemo(
    () => detalle.inscripciones.filter((i) => i.estado === 'CONFIRMADO'),
    [detalle.inscripciones],
  );
  const base = confirmados.length > 0 ? confirmados : detalle.inscripciones;
  const usandoTodos = confirmados.length === 0;

  const enriquecidos = useMemo(
    () =>
      base.map((ins) => {
        const info = extraerInfoMedicaMiembro(
          { datosFijosJson: ins.usuario.datosFijosJson ?? {} },
          ins.usuario.snapshotLegajo
            ? { respuestasSnapshotJson: ins.usuario.snapshotLegajo }
            : undefined,
        );
        const snap = (ins.usuario.snapshotLegajo ?? {}) as Record<string, unknown>;
        const tel =
          info.telEmergencia1 ||
          (typeof snap.tel_emergencia_1 === 'string' && snap.tel_emergencia_1) ||
          (typeof snap.emergencia_telefono === 'string' && snap.emergencia_telefono) ||
          ins.usuario.telefonoContacto ||
          null;
        return { ins, info, tel };
      }),
    [base],
  );

  const dietasAgrupadas = useMemo(() => {
    const mapa = new Map<string, Array<{ nombre: string; unidad: string | null; detalle: string | null; usuarioId: number }>>();
    for (const { ins, info } of enriquecidos) {
      if (!info.tieneDieta) continue;
      const etiquetas = info.dietasLabels.length > 0 ? info.dietasLabels : ['Otro régimen'];
      for (const et of etiquetas) {
        const arr = mapa.get(et) ?? [];
        arr.push({
          nombre: `${ins.usuario.apellido}, ${ins.usuario.nombre}`,
          unidad: ins.usuario.unidadNombre,
          detalle: info.dietaDetalle,
          usuarioId: ins.usuarioId,
        });
        mapa.set(et, arr);
      }
    }
    return [...mapa.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es'));
  }, [enriquecidos]);

  const conAlertas = useMemo(
    () =>
      enriquecidos.filter(
        ({ info }) =>
          info.tieneAlergia || info.tomaMedicacion || info.tieneCondicionCronica || info.tieneAlertas,
      ),
    [enriquecidos],
  );

  const sinFichaValidada = useMemo(
    () => enriquecidos.filter(({ ins }) => !ins.fichaValidada),
    [enriquecidos],
  );

  const handleDescargarPdf = async () => {
    setDescargandoPdf(true);
    try {
      await descargarCarpetaEmergenciaPdf(detalle);
      mostrarToast('Carpeta de emergencia PDF descargada.', 'exito');
    } catch (err) {
      mostrarToast(traducirErrorAmigable(err, 'No se pudo generar la carpeta PDF.'), 'error');
    } finally {
      setDescargandoPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="s-panel rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="text-sm font-extrabold text-ink flex items-center gap-2">
            <HeartPulse className="w-4.5 h-4.5 text-brand" />
            <span>Carpeta operativa de salud y cocina</span>
          </div>
          <p className="text-xs text-ink-muted">
            {usandoTodos
              ? 'Todavía no hay confirmados; se muestran todos los invitados.'
              : `Resumen armado sobre ${confirmados.length} confirmados. Funciona también sin señal.`}
          </p>
        </div>

        <Button
          type="button"
          variant="primary"
          size="sm"
          loading={descargandoPdf}
          onClick={() => void handleDescargarPdf()}
        >
          <FileDown className="w-4 h-4" />
          <span>Descargar Carpeta PDF</span>
        </Button>
      </div>

      {/* Resumen numérico */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="s-panel rounded-xl p-3">
          <div className="text-[11px] font-bold uppercase text-ink-muted">
            {usandoTodos ? 'Invitados' : 'Confirmados'}
          </div>
          <div className="text-xl font-extrabold s-tabular text-ink">{enriquecidos.length}</div>
        </div>
        <div className="s-panel rounded-xl p-3">
          <div className="text-[11px] font-bold uppercase text-ink-muted">Con alertas</div>
          <div className="text-xl font-extrabold s-tabular text-rose-600 dark:text-rose-400">
            {conAlertas.length}
          </div>
        </div>
        <div className="s-panel rounded-xl p-3">
          <div className="text-[11px] font-bold uppercase text-ink-muted">Dietas esp.</div>
          <div className="text-xl font-extrabold s-tabular text-amber-600 dark:text-amber-400">
            {enriquecidos.filter((e) => e.info.tieneDieta).length}
          </div>
        </div>
        <div className="s-panel rounded-xl p-3">
          <div className="text-[11px] font-bold uppercase text-ink-muted">Sin ficha OK</div>
          <div className="text-xl font-extrabold s-tabular text-ink-2">
            {sinFichaValidada.length}
          </div>
        </div>
      </div>

      {/* Cocina / Dietas */}
      <section className="space-y-2">
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
          <Utensils className="w-4 h-4 text-brand" />
          <span>Cocina y dietas especiales</span>
        </h4>
        {dietasAgrupadas.length === 0 ? (
          <p className="s-panel rounded-xl p-3.5 text-xs text-ink-muted">
            No se registran dietas especiales entre las personas incluidas.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {dietasAgrupadas.map(([dieta, personas]) => (
              <div key={dieta} className="s-panel rounded-xl p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-ink">{dieta}</span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold s-badge-warn s-tabular">
                    {personas.length}
                  </span>
                </div>
                <ul className="space-y-1 text-xs text-ink-2">
                  {personas.map((p) => (
                    <li key={`${dieta}-${p.usuarioId}`}>
                      <span className="font-semibold">{p.nombre}</span>
                      {p.unidad && <span className="text-ink-muted"> ({p.unidad})</span>}
                      {p.detalle && <span className="text-ink-muted"> — {p.detalle}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Medicación y alergias */}
      <section className="space-y-2">
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
          <Pill className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          <span>Alergias, medicación y condiciones médicas</span>
        </h4>
        {conAlertas.length === 0 ? (
          <p className="s-panel rounded-xl p-3.5 text-xs text-ink-muted">
            No se registran alertas médicas ni medicación entre las personas incluidas.
          </p>
        ) : (
          <div className="space-y-2">
            {conAlertas.map(({ ins, info, tel }) => (
              <div key={ins.id} className="s-panel rounded-xl p-3.5 space-y-1.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-extrabold text-ink">
                      {ins.usuario.apellido}, {ins.usuario.nombre}
                    </div>
                    <div className="text-xs text-ink-muted flex items-center gap-2 flex-wrap">
                      {ins.usuario.unidadNombre && <span>{ins.usuario.unidadNombre}</span>}
                      {info.grupoSanguineo && <span>· Grupo {info.grupoSanguineo}</span>}
                      {info.obraSocial && (
                        <span>
                          · {info.obraSocial}
                          {info.afiliadoObraSocial ? ` (${info.afiliadoObraSocial})` : ''}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {tel && (
                      <a
                        href={`tel:${tel}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-paper-2 border border-rule text-brand hover:underline"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{tel}</span>
                      </a>
                    )}
                    {caps.canViewMiembros && (
                      <Link
                        to={`/miembros/${ins.usuarioId}?tab=ficha`}
                        onClick={onCerrarDrawer}
                        className="inline-flex items-center gap-1 text-xs font-bold text-ink-2 hover:text-brand"
                      >
                        <span>Ver ficha</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {info.alertas.map((al, idx) => (
                    <span
                      key={`${ins.id}-al-${idx}`}
                      className={`px-2 py-0.5 rounded-md text-xs font-bold ${
                        al.critico ? 's-badge-err' : 's-badge-warn'
                      }`}
                    >
                      {al.titulo}
                      {al.detalle ? `: ${al.detalle}` : ''}
                    </span>
                  ))}
                  {info.tomaMedicacion && info.medicacionDetalle && (
                    <span className="px-2 py-0.5 rounded-md text-xs font-bold s-badge-info">
                      Medicación: {info.medicacionDetalle}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sin ficha validada (Fricción 3) */}
      {sinFichaValidada.length > 0 && (
        <section className="space-y-2">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            <span>Sin ficha médica validada ({sinFichaValidada.length})</span>
          </h4>
          <div className="s-panel rounded-xl divide-y divide-rule overflow-hidden">
            {sinFichaValidada.map(({ ins }) => (
              <div
                key={`sf-${ins.id}`}
                className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-bold text-ink">
                    {ins.usuario.apellido}, {ins.usuario.nombre}
                  </span>
                  {ins.usuario.unidadNombre && (
                    <span className="text-ink-muted"> · {ins.usuario.unidadNombre}</span>
                  )}
                </div>
                {caps.canViewMiembros && (
                  <Link
                    to={`/miembros/${ins.usuarioId}?tab=ficha`}
                    onClick={onCerrarDrawer}
                    className="inline-flex items-center gap-1 font-extrabold text-brand hover:underline shrink-0"
                  >
                    <span>Ir al legajo</span>
                    <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
