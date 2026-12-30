import { formatearFecha } from '../../lib/formatters';
import { calcularCronogramaBloques, formatearDuracion } from '../../lib/programaHorarios';
import {
  ESTADO_REUNION_LABEL,
  TIPO_BLOQUE_LABEL,
  type PlanReunionItem,
} from '../../services/programa.service';

function esc(valor: unknown): string {
  return String(valor ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function imprimirHojaReunion(opts: {
  unidadNombre: string;
  cicloTitulo: string;
  reunion: PlanReunionItem;
}): void {
  const { unidadNombre, cicloTitulo, reunion } = opts;
  const tituloReunion = reunion.titulo?.trim() || 'Reunión';
  const cron = calcularCronogramaBloques(reunion.horaInicio, reunion.bloques);

  const filasHtml = reunion.bloques
    .map((b) => {
      const h = cron.porBloque.get(b.id);
      const horario = h ? `${h.horaInicio}–${h.horaFin}` : '';
      const tipoLabel = b.tipoPersonalizado?.nombre ?? TIPO_BLOQUE_LABEL[b.tipo];
      const enc = [
        ...b.responsables.map((r) => `${r.nombre} ${r.apellido}`.trim()),
        b.encargadosTexto ?? '',
      ]
        .filter(Boolean)
        .join(' · ');
      const mat = [b.elementoInventario?.nombre ?? '', b.materialesTexto ?? '']
        .filter(Boolean)
        .join(' · ');
      const desc = b.descripcion ? `<div class="desc">${esc(b.descripcion)}</div>` : '';
      return `<tr>
        <td class="col-hora"><strong>${esc(horario)}</strong><div class="muted">${b.duracionMinutos} min</div></td>
        <td><span class="pill">${esc(tipoLabel)}</span></td>
        <td><strong>${esc(b.titulo)}</strong>${desc}</td>
        <td>${esc(enc || '—')}</td>
        <td>${esc(mat || '—')}</td>
      </tr>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>${esc(tituloReunion)} · ${esc(unidadNombre)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #18181b; margin: 24px; font-size: 12px; }
    h1 { font-size: 20px; margin: 0 0 4px; }
    .sub { color: #52525b; margin: 0 0 16px; }
    .meta { display: flex; flex-wrap: wrap; gap: 16px; padding: 10px 12px; background: #f4f4f5; border-radius: 8px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #d4d4d8; padding: 8px; text-align: left; vertical-align: top; }
    th { background: #f4f4f5; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    .col-hora { white-space: nowrap; width: 105px; }
    .muted { color: #71717a; font-size: 11px; }
    .desc { color: #3f3f46; font-size: 11px; margin-top: 3px; white-space: pre-line; }
    .pill { display: inline-block; padding: 2px 6px; border-radius: 999px; border: 1px solid #d4d4d8; font-size: 10px; font-weight: 600; }
    .box { margin-top: 14px; padding: 10px 12px; border: 1px solid #d4d4d8; border-radius: 8px; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>${esc(tituloReunion)}</h1>
  <p class="sub">${esc(unidadNombre)} · Ciclo: ${esc(cicloTitulo)} · ${esc(ESTADO_REUNION_LABEL[reunion.estado])}</p>
  <div class="meta">
    <div><strong>Fecha:</strong> ${esc(formatearFecha(reunion.fecha))}</div>
    <div><strong>Horario:</strong> ${esc(reunion.horaInicio)}–${esc(reunion.horaFin)} hs (${esc(formatearDuracion(cron.totalMinutos))} planificados)</div>
    ${reunion.lugar ? `<div><strong>Lugar:</strong> ${esc(reunion.lugar)}</div>` : ''}
  </div>
  ${reunion.objetivoReunion ? `<div class="box"><strong>Objetivo:</strong> ${esc(reunion.objetivoReunion)}</div>` : ''}
  ${reunion.materialesTraerFamilias ? `<div class="box"><strong>Traen los chicos / familias:</strong> ${esc(reunion.materialesTraerFamilias)}</div>` : ''}
  <table>
    <thead>
      <tr>
        <th>Horario</th>
        <th>Tipo</th>
        <th>Actividad</th>
        <th>Organizadores</th>
        <th>Materiales</th>
      </tr>
    </thead>
    <tbody>
      ${filasHtml || '<tr><td colspan="5" class="muted">Sin actividades cargadas todavía.</td></tr>'}
    </tbody>
  </table>
  ${reunion.evaluacion ? `<div class="box"><strong>Evaluación post-reunión:</strong><div class="desc">${esc(reunion.evaluacion)}</div></div>` : ''}
  <script>window.onload = function(){ window.print(); };</script>
</body>
</html>`;

  const w = window.open('', '_blank', 'width=960,height=720');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}
