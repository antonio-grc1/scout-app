import { extraerInfoMedicaMiembro } from '../lib/alertasMedicas';
import { extraerAutorizadosRetiro } from '../lib/autorizadosRetiro';
import type { CampamentoDetalleResponse } from '../services/campamentos.service';

/**
 * Normaliza texto para que sea compatible con fuentes estándar WinAnsi de pdf-lib
 * sin arrojar errores ante comillas tipográficas, guiones largos o emojis.
 */
export function sanitizarTextoPdf(texto: string): string {
  return texto
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\u0020-\u00FF]/g, '')
    .trim();
}

function formatearFechaCorta(fechaIso: string): string {
  const iso = String(fechaIso ?? '').slice(0, 10);
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso;
}

function partirLineas(
  texto: string,
  maxAncho: number,
  font: { widthOfTextAtSize: (t: string, s: number) => number },
  size: number,
): string[] {
  const limpio = sanitizarTextoPdf(texto);
  if (!limpio) return [];
  const palabras = limpio.split(/\s+/);
  const lineas: string[] = [];
  let actual = '';

  for (const palabra of palabras) {
    const intento = actual ? `${actual} ${palabra}` : palabra;
    if (font.widthOfTextAtSize(intento, size) <= maxAncho) {
      actual = intento;
    } else {
      if (actual) lineas.push(actual);
      actual = palabra;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

/**
 * Genera el PDF de la Carpeta de Emergencia del campamento (dietas, alergias,
 * medicación, obra social, teléfonos y autorizados a retirar).
 * Funciona completamente en el cliente (también sin conexión).
 */
export async function generarCarpetaEmergenciaPdfBytes(
  detalle: CampamentoDetalleResponse,
): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');

  const doc = await PDFDocument.create();
  const fontRegular = await doc.embedFont(StandardFonts.Helvetica);
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const PAGE_W = 595.28; // A4
  const PAGE_H = 841.89;
  const MARGIN = 40;
  const CONTENT_W = PAGE_W - MARGIN * 2;
  const FOOTER_Y = 26;

  const confirmados = detalle.inscripciones.filter((i) => i.estado === 'CONFIRMADO');
  const listaBase = confirmados.length > 0 ? confirmados : detalle.inscripciones;
  const usandoTodos = confirmados.length === 0;

  const enriquecidos = listaBase.map((ins) => {
    const info = extraerInfoMedicaMiembro(
      { datosFijosJson: ins.usuario.datosFijosJson ?? {} },
      ins.usuario.snapshotLegajo
        ? { respuestasSnapshotJson: ins.usuario.snapshotLegajo }
        : undefined,
    );
    const autorizados = extraerAutorizadosRetiro(
      ins.usuario.datosFijosJson,
      ins.usuario.snapshotLegajo,
    );
    const snap = (ins.usuario.snapshotLegajo ?? {}) as Record<string, unknown>;
    const telEmergencia =
      info.telEmergencia1 ||
      (typeof snap.tel_emergencia_1 === 'string' && snap.tel_emergencia_1) ||
      (typeof snap.emergencia_telefono === 'string' && snap.emergencia_telefono) ||
      ins.usuario.telefonoContacto ||
      '';

    return {
      ins,
      info,
      autorizados,
      telEmergencia,
      nombreCompleto: `${ins.usuario.apellido}, ${ins.usuario.nombre}`,
    };
  });

  const conDietas = enriquecidos.filter((e) => e.info.tieneDieta);
  const conAlertas = enriquecidos.filter(
    (e) => e.info.tieneAlergia || e.info.tomaMedicacion || e.info.tieneCondicionCronica || e.info.tieneAlertas,
  );

  let page = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN;

  const nuevaPagina = () => {
    page = doc.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN;
  };

  const asegurarEspacio = (alturaNecesaria: number) => {
    if (y - alturaNecesaria < FOOTER_Y + 18) {
      nuevaPagina();
    }
  };

  const colorOscuro = rgb(0.11, 0.14, 0.18);
  const colorMuted = rgb(0.39, 0.44, 0.5);
  const colorMarca = rgb(0.08, 0.36, 0.25);
  const colorAlerta = rgb(0.68, 0.14, 0.14);
  const colorLinea = rgb(0.82, 0.85, 0.88);
  const colorFondo = rgb(0.95, 0.96, 0.97);

  // Encabezado
  page.drawRectangle({
    x: MARGIN,
    y: y - 54,
    width: CONTENT_W,
    height: 54,
    color: colorMarca,
  });

  page.drawText(sanitizarTextoPdf('CARPETA DE EMERGENCIA Y SALUD - CAMPAMENTO'), {
    x: MARGIN + 12,
    y: y - 20,
    size: 11,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  page.drawText(sanitizarTextoPdf(detalle.campamento.titulo), {
    x: MARGIN + 12,
    y: y - 36,
    size: 14,
    font: fontBold,
    color: rgb(1, 1, 1),
  });
  const subtitulo = `${detalle.campamento.lugar} | ${formatearFechaCorta(detalle.campamento.fechaInicio)} al ${formatearFechaCorta(detalle.campamento.fechaFin)} | Emitido ${formatearFechaCorta(new Date().toISOString())}`;
  page.drawText(sanitizarTextoPdf(subtitulo), {
    x: MARGIN + 12,
    y: y - 48,
    size: 8.5,
    font: fontRegular,
    color: rgb(0.9, 0.95, 0.92),
  });

  y -= 68;

  if (usandoTodos) {
    page.drawText(
      sanitizarTextoPdf('Nota: No habia confirmados al emitir; se incluyen todos los invitados.'),
      { x: MARGIN, y, size: 8.5, font: fontBold, color: colorAlerta },
    );
    y -= 14;
  }

  // KPIs
  const kpis = [
    { label: usandoTodos ? 'INVITADOS' : 'CONFIRMADOS', value: String(enriquecidos.length) },
    { label: 'ALERTAS MEDICAS', value: String(conAlertas.length) },
    { label: 'DIETAS ESPECIALES', value: String(conDietas.length) },
    {
      label: 'CON MEDICACION',
      value: String(enriquecidos.filter((e) => e.info.tomaMedicacion).length),
    },
  ];
  const kpiW = (CONTENT_W - 18) / 4;
  for (let i = 0; i < kpis.length; i++) {
    const kx = MARGIN + i * (kpiW + 6);
    page.drawRectangle({
      x: kx,
      y: y - 34,
      width: kpiW,
      height: 34,
      color: colorFondo,
      borderColor: colorLinea,
      borderWidth: 0.75,
    });
    page.drawText(kpis[i].label, {
      x: kx + 8,
      y: y - 12,
      size: 7,
      font: fontBold,
      color: colorMuted,
    });
    page.drawText(kpis[i].value, {
      x: kx + 8,
      y: y - 28,
      size: 14,
      font: fontBold,
      color: i === 1 && conAlertas.length > 0 ? colorAlerta : colorOscuro,
    });
  }
  y -= 50;

  const dibujarTituloSeccion = (titulo: string, esAlerta = false) => {
    asegurarEspacio(32);
    page.drawText(sanitizarTextoPdf(titulo), {
      x: MARGIN,
      y,
      size: 11,
      font: fontBold,
      color: esAlerta ? colorAlerta : colorMarca,
    });
    y -= 6;
    page.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_W - MARGIN, y },
      thickness: 1,
      color: esAlerta ? colorAlerta : colorMarca,
    });
    y -= 12;
  };

  // Sección 1: Cocina / Dietas
  dibujarTituloSeccion('1. Dietas especiales (Cocina)');
  if (conDietas.length === 0) {
    page.drawText(sanitizarTextoPdf('No se registran dietas especiales entre las personas incluidas.'), {
      x: MARGIN,
      y,
      size: 9,
      font: fontRegular,
      color: colorMuted,
    });
    y -= 18;
  } else {
    for (const e of conDietas) {
      const detalleDieta = [
        e.info.dietasLabels.join(', '),
        e.info.dietaDetalle || '',
      ]
        .filter(Boolean)
        .join(' - ');
      const linea = `${e.nombreCompleto}${e.ins.usuario.unidadNombre ? ` (${e.ins.usuario.unidadNombre})` : ''}: ${detalleDieta}`;
      const partes = partirLineas(linea, CONTENT_W - 10, fontRegular, 9);
      asegurarEspacio(partes.length * 12 + 4);
      for (const p of partes) {
        page.drawText(p, { x: MARGIN + 4, y, size: 9, font: fontRegular, color: colorOscuro });
        y -= 12;
      }
      y -= 2;
    }
    y -= 8;
  }

  // Sección 2: Alergias, medicación y alertas
  dibujarTituloSeccion('2. Alergias, medicacion y alertas medicas', conAlertas.length > 0);
  if (conAlertas.length === 0) {
    page.drawText(sanitizarTextoPdf('No se registran alertas medicas ni medicacion entre las personas incluidas.'), {
      x: MARGIN,
      y,
      size: 9,
      font: fontRegular,
      color: colorMuted,
    });
    y -= 18;
  } else {
    for (const e of conAlertas) {
      const itemsDetalle: string[] = [];
      const vistos = new Set<string>();
      const agregarDetalle = (txt: string) => {
        const limpio = txt.trim();
        if (!limpio) return;
        const clave = limpio.toLowerCase();
        if (vistos.has(clave)) return;
        vistos.add(clave);
        itemsDetalle.push(limpio);
      };
      if (e.info.tieneAlergia) {
        agregarDetalle(`Alergia: ${[...e.info.alergiasLabels, e.info.alergiasDetalle].filter(Boolean).join(' - ') || 'Si'}`);
      }
      if (e.info.tomaMedicacion) {
        agregarDetalle(`Medicacion: ${[...e.info.medicacionLabels, e.info.medicacionDetalle].filter(Boolean).join(' - ') || 'Si'}`);
      }
      if (e.info.tieneCondicionCronica) {
        agregarDetalle(`Condicion: ${[...e.info.condicionesLabels, e.info.condicionesDetalle].filter(Boolean).join(' - ') || 'Si'}`);
      }
      if (e.info.restriccionFisica) {
        agregarDetalle(`Restriccion fisica: ${e.info.restriccionFisica}`);
      }
      // Incluir TODAS las alertas restantes (anticoagulado, convulsiones, cirugías, tratamiento, CUD, salud mental, etc.)
      for (const al of e.info.alertas) {
        if (
          (al.id === 'alergia' && e.info.tieneAlergia) ||
          (al.id === 'medicacion' && e.info.tomaMedicacion) ||
          (al.id === 'cronica' && e.info.tieneCondicionCronica) ||
          (al.id === 'restriccion' && e.info.restriccionFisica)
        ) {
          continue;
        }
        agregarDetalle(
          `${al.titulo}${al.detalle && al.detalle !== 'Sí' && al.detalle !== 'Si' ? `: ${al.detalle}` : ''}`,
        );
      }

      const cabecera = `${e.nombreCompleto}${e.info.grupoSanguineo ? ` | Grupo: ${e.info.grupoSanguineo}` : ''}${e.telEmergencia ? ` | Tel: ${e.telEmergencia}` : ''}`;
      const lineasDetalle = partirLineas(itemsDetalle.join(' | '), CONTENT_W - 14, fontRegular, 8.5);
      const altoBloque = 16 + lineasDetalle.length * 11 + 8;
      asegurarEspacio(altoBloque);

      page.drawRectangle({
        x: MARGIN,
        y: y - altoBloque + 8,
        width: CONTENT_W,
        height: altoBloque - 4,
        color: rgb(1, 0.96, 0.96),
        borderColor: rgb(0.92, 0.78, 0.78),
        borderWidth: 0.6,
      });

      page.drawText(sanitizarTextoPdf(cabecera), {
        x: MARGIN + 8,
        y: y - 6,
        size: 9.2,
        font: fontBold,
        color: colorOscuro,
      });
      y -= 18;
      for (const l of lineasDetalle) {
        page.drawText(l, { x: MARGIN + 10, y, size: 8.5, font: fontRegular, color: colorAlerta });
        y -= 11;
      }
      y -= 10;
    }
    y -= 6;
  }

  // Sección 3: Listado general de emergencia y autorizados a retirar
  dibujarTituloSeccion('3. Listado general de emergencia y autorizados a retirar');
  for (const e of enriquecidos) {
    const metaLinea = [
      e.ins.usuario.dni ? `DNI ${e.ins.usuario.dni}` : '',
      e.ins.usuario.unidadNombre || '',
      e.info.grupoSanguineo ? `Grupo ${e.info.grupoSanguineo}` : '',
      e.info.obraSocial
        ? `OS: ${e.info.obraSocial}${e.info.afiliadoObraSocial ? ` (${e.info.afiliadoObraSocial})` : ''}`
        : '',
      e.telEmergencia ? `Emerg: ${e.telEmergencia}` : '',
      e.ins.fichaValidada ? 'Ficha OK' : 'SIN FICHA VALIDADA',
    ]
      .filter(Boolean)
      .join(' | ');

    const fuentesRetiro: Record<string, unknown> = {
      ...(e.ins.usuario.datosFijosJson ?? {}),
      ...((e.ins as { snapshotLegajo?: Record<string, unknown> | null }).snapshotLegajo ?? {}),
    };
    const aclaracionTenencia =
      typeof fuentesRetiro.aclaraciones_tenencia_guarda === 'string'
        ? fuentesRetiro.aclaraciones_tenencia_guarda.trim()
        : '';
    const autorizadosTxt =
      e.autorizados.length > 0
        ? `Retiro autorizado: ${e.autorizados
            .map((a) => `${a.nombre}${a.dni ? ` (DNI ${a.dni})` : ''} - ${a.vinculo}`)
            .join('; ')}`
        : 'Retiro autorizado: Sin datos en legajo';
    const lineasTenencia = aclaracionTenencia
      ? partirLineas(`ATENCION TENENCIA/GUARDA: ${aclaracionTenencia}`, CONTENT_W - 10, fontBold, 8)
      : [];

    const lineasMeta = partirLineas(metaLinea, CONTENT_W - 10, fontRegular, 8);
    const lineasAut = partirLineas(autorizadosTxt, CONTENT_W - 10, fontRegular, 8);
    const alto = 13 + lineasMeta.length * 10 + lineasAut.length * 10 + lineasTenencia.length * 10 + 8;
    asegurarEspacio(alto);

    page.drawText(sanitizarTextoPdf(e.nombreCompleto), {
      x: MARGIN + 4,
      y,
      size: 9.2,
      font: fontBold,
      color: colorOscuro,
    });
    y -= 11;
    for (const lm of lineasMeta) {
      page.drawText(lm, { x: MARGIN + 4, y, size: 8, font: fontRegular, color: colorMuted });
      y -= 10;
    }
    for (const la of lineasAut) {
      page.drawText(la, { x: MARGIN + 4, y, size: 8, font: fontRegular, color: colorOscuro });
      y -= 10;
    }
    for (const lt of lineasTenencia) {
      page.drawText(lt, { x: MARGIN + 4, y, size: 8, font: fontBold, color: colorAlerta });
      y -= 10;
    }
    page.drawLine({
      start: { x: MARGIN, y: y + 2 },
      end: { x: PAGE_W - MARGIN, y: y + 2 },
      thickness: 0.4,
      color: colorLinea,
    });
    y -= 8;
  }

  // Numeración de páginas
  const paginas = doc.getPages();
  const total = paginas.length;
  for (let i = 0; i < total; i++) {
    const p = paginas[i];
    const pie = sanitizarTextoPdf(`Grupo Scout Juan XXIII - ${detalle.campamento.titulo} | Pagina ${i + 1} de ${total}`);
    p.drawText(pie, {
      x: MARGIN,
      y: FOOTER_Y - 8,
      size: 7.5,
      font: fontRegular,
      color: colorMuted,
    });
  }

  return await doc.save();
}

export async function descargarCarpetaEmergenciaPdf(
  detalle: CampamentoDetalleResponse,
): Promise<void> {
  const bytes = await generarCarpetaEmergenciaPdfBytes(detalle);
  const blob = new Blob([bytes.slice().buffer as ArrayBuffer], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  const nombreLimpio = detalle.campamento.titulo.replace(/[^a-zA-Z0-9]+/g, '_');
  const hoy = new Date().toISOString().slice(0, 10);
  enlace.href = url;
  enlace.setAttribute('download', `Carpeta_Emergencia_${nombreLimpio}_${hoy}.pdf`);
  document.body.appendChild(enlace);
  enlace.click();
  document.body.removeChild(enlace);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
