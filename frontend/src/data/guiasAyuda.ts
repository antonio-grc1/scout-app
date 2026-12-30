import type { Capabilities } from '../core/capabilities';
import { normalizarTextoBusqueda } from '../lib/formatters';

export type PerfilAyuda = 'familias' | 'protagonistas' | 'educadores' | 'cooperadora';

export interface PrimerPasoAyuda {
  titulo: string;
  detalle: string;
  ruta?: string;
  rutaLabel?: string;
  puedeNavegar?: (caps: Capabilities) => boolean;
}

export interface InfoPerfilAyuda {
  id: PerfilAyuda;
  label: string;
  labelCorto: string;
  descripcion: string;
  primerosPasos: readonly PrimerPasoAyuda[];
}

export interface GuiaAyudaItem {
  id: string;
  perfil: PerfilAyuda;
  categoria: string;
  titulo: string;
  resumen: string;
  tiempoEstimado: string;
  dispositivo: 'celular' | 'compu' | 'ambos';
  pasos: readonly string[];
  consejo?: string;
  ruta?: string;
  rutaLabel?: string;
  puedeNavegar?: (caps: Capabilities) => boolean;
  palabrasClave: readonly string[];
}

export interface FaqAyudaItem {
  id: string;
  perfiles: readonly PerfilAyuda[];
  pregunta: string;
  respuesta: string;
  palabrasClave: readonly string[];
}

export const PERFILES_AYUDA: Record<PerfilAyuda, InfoPerfilAyuda> = {
  familias: {
    id: 'familias',
    label: 'Familias',
    labelCorto: 'Familias',
    descripcion:
      'Todo lo que necesitás para acompañar a tus hijos desde el celular: cuotas, transferencias, ficha médica, campamentos y avisos.',
    primerosPasos: [
      {
        titulo: 'Ingresá con DNI y cambiá la clave inicial',
        detalle:
          'Entrá con el DNI (sin puntos) del protagonista y la contraseña provisoria. En el primer ingreso te va a pedir elegir una nueva de al menos 8 caracteres, distinta del DNI.',
      },
      {
        titulo: 'Instalá la app y activá las notificaciones',
        detalle:
          'Sumala a la pantalla de inicio del celular y activá los avisos para enterarte al instante de campamentos, cambios de horario y comprobantes.',
        ruta: '/mi-espacio?tab=perfil',
        rutaLabel: 'Ir a Mi Perfil',
      },
      {
        titulo: 'Cargá a tus otros hijos en el mismo celular',
        detalle:
          'Usá "Cuentas en este navegador" → "Agregar otra cuenta" para alternar entre hasta 5 hermanos sin cerrar sesión, o revisá todo junto en Mi familia.',
        ruta: '/mi-espacio?tab=familia',
        rutaLabel: 'Ir a Mi familia',
      },
      {
        titulo: 'Completá la ficha médica y revisá cuotas',
        detalle:
          'Llená el legajo anual en Mi Legajo (descargá el PDF con QR para entregar firmado) y consultá vencimientos o informá transferencias desde Mis cuotas.',
        ruta: '/mi-espacio?tab=cuotas',
        rutaLabel: 'Ir a Mis cuotas',
      },
    ],
  },
  protagonistas: {
    id: 'protagonistas',
    label: 'Protagonistas',
    labelCorto: 'Protagonistas',
    descripcion:
      'Tu espacio scout en el celular: progresión personal, asistencia, campamentos, calendario, biblioteca y tu credencial con QR.',
    primerosPasos: [
      {
        titulo: 'Entrá y personalizá tu app',
        detalle:
          'Iniciá sesión con tu DNI sin puntos, cambiá la clave inicial e instalá la app en tu celular. Desde Apariencia podés elegir modo claro u oscuro.',
        ruta: '/mi-espacio?tab=perfil',
        rutaLabel: 'Ir a Mi Perfil',
      },
      {
        titulo: 'Revisá tu progresión y próximos campamentos',
        detalle:
          'En Mi progresión seguís tus etapas, desafíos e insignias. En Campamentos ves las invitaciones activas para confirmar si asistís.',
        ruta: '/mi-espacio?tab=progresion',
        rutaLabel: 'Ver Mi progresión',
        puedeNavegar: (caps) => caps.canViewProgresion,
      },
      {
        titulo: 'Agendá actividades y bajá materiales',
        detalle:
          'Consultá el Calendario del grupo y guardá archivos de la Biblioteca para tenerlos disponibles incluso sin internet.',
        ruta: '/calendario',
        rutaLabel: 'Abrir Calendario',
        puedeNavegar: (caps) => caps.canViewCalendario,
      },
    ],
  },
  educadores: {
    id: 'educadores',
    label: 'Educadores',
    labelCorto: 'Educadores',
    descripcion:
      'Herramientas de gestión pedagógica y operativa para el sábado y la semana: asistencia, programa, progresión, legajos, pases, campamentos y avisos.',
    primerosPasos: [
      {
        titulo: 'Ubicá tu Unidad activa y el buscador Ctrl+K',
        detalle:
          'Si tenés más de una sección asignada, elegila arriba en Unidad activa. Con Ctrl+K (o la lupa en el celular) saltás rápido a cualquier miembro o acción.',
        ruta: '/inicio',
        rutaLabel: 'Ir a Inicio',
      },
      {
        titulo: 'Revisá alertas médicas y prepará el Modo Campamento',
        detalle:
          'Antes de salir al campo o al sábado, abrí alertas médicas en Inicio y tocá "Preparar para Campamento" para guardar los datos en el celular y usarlos sin señal.',
        ruta: '/inicio',
        rutaLabel: 'Ver tablero de Inicio',
      },
      {
        titulo: 'Tomá asistencia y organizá el sábado',
        detalle:
          'Usá Asistencia (vista Pase de lista en celular o Planilla en compu) y planificá cada encuentro con tiempos y materiales desde Programa.',
        ruta: '/asistencia',
        rutaLabel: 'Ir a Asistencia',
        puedeNavegar: (caps) => caps.canTomarAsistencia || caps.canVerAsistenciaUnidad,
      },
      {
        titulo: 'Seguimiento semanal: progresión, legajos y avisos',
        detalle:
          'Actualizá hitos en Progresión, validá fichas en papel con el Escáner QR en Legajos y enviá comunicados con control de lectura desde Avisos.',
        ruta: '/legajos',
        rutaLabel: 'Ir a Legajos',
        puedeNavegar: (caps) => caps.canViewLegajosModule,
      },
    ],
  },
  cooperadora: {
    id: 'cooperadora',
    label: 'Cooperadora y Tesorería',
    labelCorto: 'Cooperadora',
    descripcion:
      'Gestión económica transparente y ordenada para el traspaso de comisión: cobranzas, aprobación de transferencias, caja, balance, eventos e inventario.',
    primerosPasos: [
      {
        titulo: 'Revisá primero los comprobantes pendientes',
        detalle:
          'El número en rojo sobre Tesorería indica transferencias informadas por las familias esperando revisión. Aprobalas o rechazalas desde Comprobantes.',
        ruta: '/tesoreria?sub=comprobantes',
        rutaLabel: 'Ir a Comprobantes',
        puedeNavegar: (caps) => caps.canSeeTesoreriaGestion,
      },
      {
        titulo: 'Verificá planes mensuales y cobranzas',
        detalle:
          'En Planes y Conceptos controlás las cuotas del ciclo y cargos puntuales. En Cobranzas y Familias registrás pagos presenciales y descuentos.',
        ruta: '/tesoreria?sub=cobranzas',
        rutaLabel: 'Ir a Cobranzas',
        puedeNavegar: (caps) => caps.canSeeTesoreriaGestion,
      },
      {
        titulo: 'Mantené al día caja, gastos e inventario',
        detalle:
          'Cargá movimientos y traspasos en Caja, Bancos y Gastos, revisá el Cuadro de Resultados y gestioná compras o arreglos en Inventario.',
        ruta: '/tesoreria?sub=caja-gastos',
        rutaLabel: 'Ir a Caja y Gastos',
        puedeNavegar: (caps) => caps.canSeeCajaContabilidad || caps.canRegistrarGastos,
      },
    ],
  },
};

export const GUIAS_AYUDA: readonly GuiaAyudaItem[] = [
  // =========================================================================
  // FAMILIAS (8)
  // =========================================================================
  {
    id: 'fam-primer-ingreso',
    perfil: 'familias',
    categoria: 'Acceso y cuenta',
    titulo: 'Primer ingreso y cambio de contraseña inicial',
    resumen: 'Cómo iniciar sesión con DNI por primera vez y recuperar tu clave si la olvidaste.',
    tiempoEstimado: '1 min',
    dispositivo: 'ambos',
    pasos: [
      'Abrí el enlace de la app del Grupo Scout Juan XXIII N° 196 en tu navegador.',
      'Ingresá el DNI del protagonista (solo números, sin puntos ni espacios) y la contraseña inicial que te dio el grupo.',
      'En el primer acceso, el sistema te va a pedir crear una contraseña nueva de al menos 8 caracteres, distinta del DNI. Repetila para confirmar y guardá.',
      'Si más adelante olvidás tu contraseña, tocá "¿Olvidaste tu contraseña?" en la pantalla de ingreso e ingresá el DNI para recibir el enlace de restablecimiento en el correo registrado.',
    ],
    consejo:
      'Si todavía no tenés correo cargado en la ficha o no te llega el email, avisá a los educadores de tu rama para actualizar tu mail o reiniciar la clave.',
    ruta: '/mi-espacio?tab=perfil',
    rutaLabel: 'Ir a Mi Perfil',
    palabrasClave: [
      'login',
      'entrar',
      'dni',
      'clave',
      'contrasena',
      'olvide',
      'restablecer',
      'primer ingreso',
    ],
  },
  {
    id: 'fam-instalar-push',
    perfil: 'familias',
    categoria: 'Acceso y cuenta',
    titulo: 'Instalar la app en el celular y activar notificaciones',
    resumen: 'Poné el ícono del grupo en tu pantalla de inicio y recibí avisos importantes al instante.',
    tiempoEstimado: '1 min',
    dispositivo: 'celular',
    pasos: [
      'En Android (Chrome): tocá el botón "Instalar app" que aparece en la barra superior o en Mi Perfil, y confirmá "Instalar".',
      'En iPhone (Safari): abrí la app desde Safari, tocá el ícono de Compartir (cuadrado con flecha hacia arriba) y elegí "Agregar a inicio".',
      'Abrí la app desde el ícono nuevo que quedó en tu celular.',
      'Cuando te lo pregunte (o desde Mi Perfil), activá las notificaciones push para recibir alertas de avisos, campamentos y vencimientos.',
    ],
    consejo:
      'Si en iPhone no ves la opción de notificaciones, primero agregá la app a la pantalla de inicio y abrila desde ahí (no desde Safari).',
    ruta: '/mi-espacio?tab=perfil',
    rutaLabel: 'Abrir Mi Perfil',
    palabrasClave: [
      'instalar',
      'pwa',
      'android',
      'iphone',
      'ios',
      'safari',
      'chrome',
      'notificaciones',
      'push',
      'icono',
    ],
  },
  {
    id: 'fam-multicuenta-familia',
    perfil: 'familias',
    categoria: 'Acceso y cuenta',
    titulo: 'Varios hermanos en el mismo celular y vista Mi familia',
    resumen: 'Agregá hasta 5 cuentas en el mismo dispositivo y revisá la situación de todos tus hijos junta.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'En computadora: abrí el menú de tu cuenta abajo a la izquierda en la barra lateral. En celular: tocá "Más" en la barra inferior.',
      'Buscá la sección "Cuentas en este navegador" y tocá "Agregar otra cuenta".',
      'Ingresá el DNI y contraseña del otro hermano o de tu propia cuenta de adulto. Podés tener hasta 5 cuentas guardadas al mismo tiempo.',
      'Para cambiar entre ellas, tocá el nombre del miembro en esa misma lista (sin tener que volver a escribir la clave).',
      'Además, desde Mi espacio → Mi familia ves un resumen unificado de todos los hermanos: cuotas vencidas, estado de ficha médica, asistencia y confirmaciones de campamento.',
    ],
    consejo:
      'Cuando termines de usar un celular o computadora prestada, usá "Cerrar todas las cuentas" para mayor seguridad.',
    ruta: '/mi-espacio?tab=familia',
    rutaLabel: 'Ir a Mi familia',
    palabrasClave: [
      'hermanos',
      'hijos',
      'varias cuentas',
      'multi cuenta',
      'cambiar cuenta',
      'familia',
      'agregar otra cuenta',
    ],
  },
  {
    id: 'fam-cuotas-transferencias',
    perfil: 'familias',
    categoria: 'Cuotas y pagos',
    titulo: 'Ver cuotas, informar una transferencia y bajar recibos',
    resumen: 'Consultá vencimientos, copiá los datos bancarios, subí el comprobante y descargá tu recibo oficial.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'Entrá a Mi espacio → Mis cuotas. Ahí ves el saldo vencido, los próximos vencimientos y el saldo a favor (si corresponde).',
      'Consultá los datos para pagar (CBU, alias o titular) y realizá la transferencia desde tu banco o billetera virtual.',
      'Volvé a Mis cuotas y tocá "Informar transferencia". Seleccioná las cuotas o conceptos que estás pagando, cargá la fecha, el monto y adjuntá la foto o PDF del comprobante.',
      'El comprobante queda en revisión hasta que Tesorería lo apruebe. Podés seguir su estado en esa misma pantalla.',
      'Una vez acreditado el pago (o cuando pagás en efectivo), vas a poder descargar el recibo de pago directamente desde el historial.',
    ],
    consejo:
      'Si pagás cuotas de dos hermanos en una sola transferencia, entrá desde Mi familia para seleccionar los cargos vencidos de ambos.',
    ruta: '/mi-espacio?tab=cuotas',
    rutaLabel: 'Ir a Mis cuotas',
    palabrasClave: [
      'cuota',
      'pago',
      'transferencia',
      'comprobante',
      'cbu',
      'alias',
      'recibo',
      'deuda',
      'vencimiento',
    ],
  },
  {
    id: 'fam-legajo-medico',
    perfil: 'familias',
    categoria: 'Legajo y salud',
    titulo: 'Completar el legajo y la ficha médica anual',
    resumen: 'Cargá los datos médicos online (con guardado local si se corta internet) y generá el PDF con QR.',
    tiempoEstimado: '5 min',
    dispositivo: 'ambos',
    pasos: [
      'Entrá a Mi espacio → Mi Legajo. Seleccioná el documento correspondiente (ficha médica o legajo anual).',
      'Completá cada sección con cuidado, especialmente alergias, dietas, medicación y teléfonos de emergencia.',
      'Si te quedás sin señal mientras llenás el formulario, tus respuestas quedan guardadas como borrador en el navegador para enviarlas cuando vuelva la conexión.',
      'Al enviar el formulario, descargá el PDF oficial que incluye el código QR de verificación.',
      'Imprimilo, firmalo en papel y entregáselo a los educadores de la rama para que escaneen el QR y la ficha quede "Ficha al día".',
    ],
    consejo:
      'Si modificás algún dato después de haber entregado el papel, el estado cambia a "Datos editados (Reimprimir)" para que vuelvas a firmar la versión actualizada.',
    ruta: '/mi-espacio?tab=legajo',
    rutaLabel: 'Ir a Mi Legajo',
    palabrasClave: [
      'legajo',
      'ficha medica',
      'salud',
      'pdf',
      'qr',
      'firma',
      'alergia',
      'dieta',
      'autorizacion',
    ],
  },
  {
    id: 'fam-campamentos-inasistencia',
    perfil: 'familias',
    categoria: 'Actividades',
    titulo: 'Confirmar campamentos y avisar inasistencia a un sábado',
    resumen: 'Respondé rápido si tu hijo asiste a una salida y avisá con anticipación cuando no pueda ir.',
    tiempoEstimado: '1 min',
    dispositivo: 'celular',
    pasos: [
      'Para campamentos o salidas: entrá a Campamentos desde el menú (o desde Mi familia). Vas a ver el número de invitaciones pendientes.',
      'Leé la fecha, el lugar y el costo de la salida, y tocá Confirmar asistencia o No asiste.',
      'Para avisar que un sábado no va a poder asistir: entrá a Mi espacio → Mi familia o Mi espacio → Mi Asistencia.',
      'Usá la opción de avisar inasistencia, elegí la fecha y sumá un breve comentario para que los educadores puedan organizar mejor la actividad.',
    ],
    consejo:
      'Antes de un campamento revisá que la ficha médica esté en estado "Ficha al día" y que no queden cuotas pendientes de esa salida.',
    ruta: '/campamentos',
    rutaLabel: 'Ir a Campamentos',
    puedeNavegar: (caps) => caps.canViewCampamentos,
    palabrasClave: [
      'campamento',
      'salida',
      'confirmar',
      'rsvp',
      'inasistencia',
      'falta',
      'sabado',
      'avisar',
    ],
  },
  {
    id: 'fam-eventos-vales',
    perfil: 'familias',
    categoria: 'Actividades',
    titulo: 'Eventos del grupo: pedidos y vales QR',
    resumen: 'Revisá campañas de recaudación activas, cargá pedidos y mostrá los vales QR al retirar.',
    tiempoEstimado: '1 min',
    dispositivo: 'celular',
    pasos: [
      'Entrá a Mi espacio → Mis Pedidos y Vales.',
      'En los eventos publicados podés ver los productos disponibles y cargar un pedido asignado al protagonista.',
      'Una vez registrado el pedido, vas a tener tus vales digitales con código QR.',
      'El día del evento, abrí el vale en el celular y mostráselo al equipo de organización para que lo escaneen y entreguen el pedido.',
    ],
    consejo:
      'Si el evento acredita ganancias por venta a favor de la familia, el detalle se refleja en la cuenta una vez finalizado y liquidado el evento.',
    ruta: '/mi-espacio?tab=pedidos',
    rutaLabel: 'Ir a Mis Pedidos y Vales',
    puedeNavegar: (caps) => caps.canViewEventos,
    palabrasClave: ['evento', 'pedido', 'vale', 'qr', 'retirar', 'pollada', 'rifa', 'venta'],
  },
  {
    id: 'fam-avisos-calendario-credencial',
    perfil: 'familias',
    categoria: 'Día a día',
    titulo: 'Avisos, Google Calendar y Credencial Scout digital',
    resumen: 'Mantenete al día con los comunicados, sincronizá fechas en tu celular y llevá la credencial a mano.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'Entrá a Avisos (o tocá la campana arriba a la derecha) para leer todos los comunicados oficiales y marcarlos como leídos.',
      'En Calendario podés alternar entre vista de mes y agenda, filtrar por tipo de actividad o conectar las fechas a tu Google Calendar con el enlace de suscripción iCal (o exportar el mes en .ics).',
      'En Mi espacio → Mi Perfil encontrás la Credencial Scout digital con código QR, que podés ampliar en pantalla o descargar como imagen.',
      'También en Mi Perfil podés actualizar teléfono, correo de contacto y foto del miembro.',
    ],
    consejo:
      'Conectando el Calendario por suscripción iCal, cualquier campamento o reunión nueva aparece sola en tu calendario del celular.',
    ruta: '/calendario',
    rutaLabel: 'Abrir Calendario',
    puedeNavegar: (caps) => caps.canViewCalendario,
    palabrasClave: [
      'avisos',
      'comunicados',
      'calendario',
      'google calendar',
      'ical',
      'ics',
      'credencial',
      'perfil',
      'foto',
      'telefono',
    ],
  },

  // =========================================================================
  // PROTAGONISTAS (6)
  // =========================================================================
  {
    id: 'prot-ingreso-apariencia',
    perfil: 'protagonistas',
    categoria: 'Empezar',
    titulo: 'Primer ingreso, instalar la app y modo claro/oscuro',
    resumen: 'Accedé con tu DNI, dejá el ícono en el celular y elegí cómo querés ver la app.',
    tiempoEstimado: '1 min',
    dispositivo: 'celular',
    pasos: [
      'Entrá con tu DNI (sin puntos) y la clave inicial que te pasaron tus educadores.',
      'Cambiá tu contraseña por una propia de al menos 8 caracteres que no sea tu DNI.',
      'Tocá "Instalar app" (o "Agregar a inicio" en Safari si usás iPhone) para tenerla como una app más.',
      'Usá el botón de tema arriba a la derecha (o Apariencia en el menú Más) para alternar entre modo claro y oscuro.',
    ],
    consejo:
      'En la barra inferior del celular siempre tenés a mano Inicio, Progresión, Mi espacio y Calendario.',
    ruta: '/mi-espacio?tab=perfil',
    rutaLabel: 'Ir a Mi Perfil',
    palabrasClave: ['entrar', 'instalar', 'oscuro', 'claro', 'tema', 'apariencia', 'dni', 'clave'],
  },
  {
    id: 'prot-progresion',
    perfil: 'protagonistas',
    categoria: 'Tu camino scout',
    titulo: 'Seguir Mi progresión paso a paso',
    resumen: 'Consultá tu etapa actual, Rastros, Cartas, Fichas, Plan Rover e insignias obtenidas.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'Tocá "Mi progresión" en el menú lateral o en la barra inferior del celular.',
      'Vas a ver tu etapa actual de la rama y el avance acumulado en cada área o desafío.',
      'Explorá las actividades, objetivos o metas correspondientes a tu rama (Rastros, Cartas, Fichas o Plan Rover) y revisá qué ya está validado por tus educadores.',
      'Consultá también la sección de insignias y especialidades para ver tu historial completo.',
    ],
    consejo:
      'Antes de las charlas de progresión con tus educadores, pegale una mirada rápida a lo que te falta para elegir tus próximos desafíos.',
    ruta: '/mi-espacio?tab=progresion',
    rutaLabel: 'Ir a Mi progresión',
    puedeNavegar: (caps) => caps.canViewProgresion,
    palabrasClave: [
      'progresion',
      'etapa',
      'rastros',
      'cartas',
      'fichas',
      'plan rover',
      'insignias',
      'objetivos',
      'desafios',
    ],
  },
  {
    id: 'prot-asistencia-campamentos',
    perfil: 'protagonistas',
    categoria: 'Actividades',
    titulo: 'Ver Mi asistencia y confirmar Campamentos',
    resumen: 'Chequeá tu porcentaje de presencia del ciclo y respondé invitaciones a salidas.',
    tiempoEstimado: '1 min',
    dispositivo: 'celular',
    pasos: [
      'Entrá a Mi espacio → Mi Asistencia para ver tu porcentaje de presentes y el listado de reuniones del año.',
      'Si sabés que un sábado no podés ir, avisá desde esa misma pestaña para que tu rama esté al tanto.',
      'Entrá a Campamentos para ver las salidas abiertas de tu sección o del grupo.',
      'Revisá fecha, lugar y observaciones, y confirmá si asistís antes de la fecha límite.',
    ],
    consejo:
      'Las notificaciones push te avisan cuando se publica un campamento nuevo o un cambio de horario.',
    ruta: '/campamentos',
    rutaLabel: 'Ir a Campamentos',
    puedeNavegar: (caps) => caps.canViewCampamentos,
    palabrasClave: ['asistencia', 'presentes', 'porcentaje', 'campamento', 'salida', 'confirmar'],
  },
  {
    id: 'prot-calendario-biblioteca',
    perfil: 'protagonistas',
    categoria: 'Actividades',
    titulo: 'Calendario del grupo y Biblioteca offline',
    resumen: 'Consultá fechas próximas y bajá reglamentos, listas de equipo o cancioneros para leer sin señal.',
    tiempoEstimado: '1 min',
    dispositivo: 'ambos',
    pasos: [
      'Abrí Calendario para ver las reuniones, salidas, campamentos, eventos y cumpleaños en vista mensual o agenda.',
      'Si querés llevar todo en tu Google Calendar, tocá el botón para conectar el calendario con tu enlace iCal.',
      'Entrá a Biblioteca para buscar documentos, PDFs, imágenes o enlaces compartidos para tu rama.',
      'En los archivos que necesites llevar al campamento, activá el guardado offline para abrirlos aunque no tengas datos ni Wi-Fi.',
    ],
    consejo:
      'La lista de equipo de campamento es ideal para guardar offline antes de salir de casa.',
    ruta: '/biblioteca',
    rutaLabel: 'Abrir Biblioteca',
    puedeNavegar: (caps) => caps.canViewBiblioteca,
    palabrasClave: ['calendario', 'biblioteca', 'pdf', 'cancionero', 'equipo', 'offline', 'sin señal'],
  },
  {
    id: 'prot-credencial',
    perfil: 'protagonistas',
    categoria: 'Tu espacio',
    titulo: 'Credencial Scout digital y datos de contacto',
    resumen: 'Llevá tu credencial con código QR en el celular y mantené tu foto y contacto actualizados.',
    tiempoEstimado: '1 min',
    dispositivo: 'celular',
    pasos: [
      'Andá a Mi espacio → Mi Perfil.',
      'Bajá hasta tu Credencial Scout digital: podés tocarla para ver el QR en grande o descargarla como imagen.',
      'Si querés cambiar o subir tu foto de perfil, hacelo desde esa misma pestaña.',
      'Revisá que tu correo y teléfono sean correctos (para menores de 18 también figuran los datos de contacto del adulto responsable).',
    ],
    consejo:
      'Guardar la imagen del QR en favoritos de tu galería te permite mostrarla aún más rápido.',
    ruta: '/mi-espacio?tab=perfil',
    rutaLabel: 'Ir a Mi Perfil',
    palabrasClave: ['credencial', 'qr', 'carnet', 'foto', 'perfil', 'contacto'],
  },
  {
    id: 'prot-eventos-vales',
    perfil: 'protagonistas',
    categoria: 'Tu espacio',
    titulo: 'Ver tus pedidos y vales QR de eventos',
    resumen: 'Consultá las campañas del grupo y mostrá tu código QR cuando retirás un pedido.',
    tiempoEstimado: '1 min',
    dispositivo: 'celular',
    pasos: [
      'Entrá a Mi espacio → Mis Pedidos y Vales.',
      'Revisá los eventos activos y el estado de cada pedido cargado a tu nombre.',
      'Al momento de retirar el producto en el evento, abrí el vale QR en tu pantalla.',
      'Mostraselo a quien entrega para que lo escanee y marque el retiro al instante.',
    ],
    consejo:
      'Subí el brillo de la pantalla al momento de escanear el QR para que la lectura sea instantánea.',
    ruta: '/mi-espacio?tab=pedidos',
    rutaLabel: 'Ir a Mis Pedidos y Vales',
    puedeNavegar: (caps) => caps.canViewEventos,
    palabrasClave: ['evento', 'vale', 'qr', 'pedido', 'retiro', 'venta'],
  },

  // =========================================================================
  // EDUCADORES (9)
  // =========================================================================
  {
    id: 'edu-navegacion-rapida',
    perfil: 'educadores',
    categoria: 'Inicio rápido',
    titulo: 'Moverte rápido: Unidad activa, Ciclo, Ctrl+K y Escáner QR',
    resumen: 'Los 4 atajos que te ahorran más tiempo en el uso diario de la plataforma.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'Selector de Unidad activa (barra superior): si colaborás en más de una sección o tenés alcance global, filtrá todo el panel por una rama específica o por "Todo el grupo".',
      'Selector de Ciclo operativo: te permite consultar años anteriores en modo histórico (solo lectura) sin mezclar datos con el ciclo actual.',
      'Buscador rápido (Ctrl+K en compu o lupa en celular): escribí nombre, apellido o DNI para saltar directo a la ficha, cuotas o progresión de cualquier miembro, o ejecutar acciones como "Tomar asistencia".',
      'Escáner QR (botón amarillo en compu o botón central en la barra inferior móvil): sirve tanto para validar legajos físicos firmados como para marcar retiros de vales de eventos.',
    ],
    consejo:
      'En computadora podés comprimir la barra lateral con el ícono de la esquina superior para ganar más espacio en las planillas.',
    ruta: '/inicio',
    rutaLabel: 'Ir a Inicio',
    palabrasClave: [
      'unidad activa',
      'ciclo',
      'historico',
      'ctrl k',
      'buscador',
      'escaner',
      'qr',
      'atajos',
    ],
  },
  {
    id: 'edu-asistencia',
    perfil: 'educadores',
    categoria: 'Sábado a sábado',
    titulo: 'Tomar Asistencia (celular, planilla y sin señal)',
    resumen: 'Pasá lista los sábados o días extra, incluso en lugares sin internet: se sincroniza solo al volver.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'Abrí Asistencia. En celular se abre directo en modo "Pase de lista" (pensado para marcar rápido con el pulgar); en computadora tenés la vista "Planilla" con varias fechas juntas.',
      'Verificá que esté seleccionada tu sección y el rango de sábados correcto (en celular los filtros se abren tocando el resumen superior).',
      'Tocá cada miembro para alternar su estado (sin marcar → presente → ausente). El contador superior se actualiza en vivo.',
      'Si hubo una reunión o salida fuera del sábado, usá "Agregar día extra" para sumar esa fecha con título propio.',
      'Tocá guardar. Si no hay señal en la sede o el campo, los cambios quedan guardados localmente y se suben automáticamente cuando recuperás conexión.',
    ],
    consejo:
      'Antes de irte sin guardar, la app te avisa para que no pierdas las marcas que cargaste en la pantalla.',
    ruta: '/asistencia',
    rutaLabel: 'Ir a Asistencia',
    puedeNavegar: (caps) => caps.canTomarAsistencia || caps.canVerAsistenciaUnidad,
    palabrasClave: [
      'asistencia',
      'pase de lista',
      'planilla',
      'sabado',
      'dia extra',
      'sin señal',
      'offline',
      'presente',
      'ausente',
    ],
  },
  {
    id: 'edu-programa',
    perfil: 'educadores',
    categoria: 'Sábado a sábado',
    titulo: 'Planificar reuniones en Programa',
    resumen: 'Armá ciclos y sábados con bloques horarios, mandá materiales a Inventario y copiá el resumen para WhatsApp.',
    tiempoEstimado: '3 min',
    dispositivo: 'compu',
    pasos: [
      'Entrá a Programa y creá o elegí el ciclo de trabajo de tu sección.',
      'Agregá las reuniones (sábados u otras fechas) y armá el cronograma con bloques horarios, duración, tipo de actividad y responsables.',
      'Podés cargar una plantilla base, duplicar bloques o copiar la estructura de una reunión anterior para ahorrar tiempo.',
      'Si un bloque necesita materiales para comprar, reponer o arreglar, usá el botón para enviarlo directo a la lista de necesidades de Inventario.',
      'Cuando esté lista la planificación, podés copiar el texto formateado para WhatsApp, avisar a las familias o imprimir la hoja del sábado.',
    ],
    consejo:
      'Usar los presets de duración hace que el cálculo de horarios de inicio y fin de cada bloque se actualice solo.',
    ruta: '/programa',
    rutaLabel: 'Ir a Programa',
    puedeNavegar: (caps) => caps.canViewPrograma,
    palabrasClave: [
      'programa',
      'ciclo',
      'reunion',
      'bloques',
      'horarios',
      'whatsapp',
      'imprimir',
      'materiales',
      'planificacion',
    ],
  },
  {
    id: 'edu-miembros-expediente',
    perfil: 'educadores',
    categoria: 'Personas y salud',
    titulo: 'Padrón de Miembros, Expedientes y Preinscripciones',
    resumen: 'Filtrá quién tiene deuda o falta ficha, abrí el expediente completo y gestioná nuevos ingresos.',
    tiempoEstimado: '3 min',
    dispositivo: 'ambos',
    pasos: [
      'Entrá a Miembros y usá los filtros rápidos superiores: Falta ficha, Con deuda, Pase sugerido, Alerta médica o Bajas.',
      'Tocá cualquier miembro para abrir su expediente (en compu se abre un panel lateral con navegación Anterior/Siguiente usando Alt+← / Alt+→, o vista completa en /miembros/:id).',
      'Dentro del expediente tenés todo en pestañas: datos personales/familiares, cuotas, ficha médica, progresión, asistencia, pases y seguridad (resetear clave).',
      'Según tus permisos, también podés dar de alta miembros nuevos, importar planillas o revisar las solicitudes que llegaron desde el formulario público de preinscripción.',
    ],
    consejo:
      'Podés compartir el enlace /preinscripcion con familias interesadas para que completen sus datos y te lleguen listos para revisar.',
    ruta: '/miembros',
    rutaLabel: 'Ir a Miembros',
    puedeNavegar: (caps) => caps.canViewMiembros,
    palabrasClave: [
      'miembros',
      'padron',
      'expediente',
      'alta',
      'importar',
      'preinscripcion',
      'filtros',
      'bajas',
      'resetear clave',
    ],
  },
  {
    id: 'edu-progresion',
    perfil: 'educadores',
    categoria: 'Pedagogía',
    titulo: 'Seguimiento de Progresión y catálogo de rama',
    resumen: 'Filtrá quién necesita acompañamiento, validá hitos e insignias y mantené actualizado el catálogo.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'Abrí Progresión para ver el estado de avance de los protagonistas de tu sección.',
      'Filtrá por "Todos", "Pendientes" o "Sin avance" para detectar rápido a quién acompañar en las próximas reuniones.',
      'Tocá un protagonista para abrir su vista detallada y registrar Rastros, Cartas, Fichas, Plan Rover o insignias.',
      'Si tenés permisos de edición, en la pestaña Catálogo podés revisar o ajustar los ítems y etapas disponibles para la rama.',
    ],
    consejo:
      'También podés acceder a la progresión individual directamente desde el expediente del miembro en la pestaña Progresión.',
    ruta: '/progresion',
    rutaLabel: 'Ir a Progresión',
    puedeNavegar: (caps) => caps.canViewProgresionUnidad || caps.canEditProgresion,
    palabrasClave: [
      'progresion',
      'rastros',
      'cartas',
      'fichas',
      'plan rover',
      'insignias',
      'catalogo',
      'etapas',
    ],
  },
  {
    id: 'edu-legajos-qr',
    perfil: 'educadores',
    categoria: 'Personas y salud',
    titulo: 'Legajos, alertas de salud y validación con Escáner QR',
    resumen: 'Controlá quién entregó su ficha anual, revisá dietas/alergias y validá papeles en un segundo.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'Entrá a Legajos y revisá el tablero de cumplimiento anual por estado (al día, falta papel, reimprimir, borrador, sin ficha).',
      'Usá la pestaña de salud para filtrar miembros con dieta, alergia, medicación o restricciones y exportar planillas (.xlsx / .csv) si necesitás llevarlas impresas.',
      'Cuando una familia te entregue el PDF impreso y firmado, tocá el botón Escáner QR de la barra superior (o el botón central del celular).',
      'Apuntá la cámara al código QR de la hoja y confirmá la validación: la ficha pasa automáticamente a "Ficha al día".',
    ],
    consejo:
      'En la pestaña de colaboradores adultos y en plantillas PDF (para permisos globales) se gestiona la documentación de mayores y el diseño de formularios.',
    ruta: '/legajos',
    rutaLabel: 'Ir a Legajos',
    puedeNavegar: (caps) => caps.canViewLegajosModule,
    palabrasClave: [
      'legajos',
      'salud',
      'dietas',
      'alergias',
      'qr',
      'validar',
      'escaner',
      'plantillas',
      'colaboradores',
      'exportar',
    ],
  },
  {
    id: 'edu-campamentos-offline',
    perfil: 'educadores',
    categoria: 'Salidas y emergencias',
    titulo: 'Gestionar Campamentos y activar Modo Campamento offline',
    resumen: 'Publicá salidas, controlá quién falta confirmar o debe ficha, y guardá todo para ir sin señal.',
    tiempoEstimado: '3 min',
    dispositivo: 'ambos',
    pasos: [
      'Entrá a Campamentos → Gestión y tocá para crear una nueva salida con título, lugar, fechas, costo, rubro e invitados (protagonistas, educadores o usuarios puntuales).',
      'Al publicarla podés activar el envío automático de un aviso para que las familias se enteren y confirmen asistencia.',
      'Abrí el detalle de cualquier campamento para filtrar por Confirmado, Pendiente, No asiste, Sin ficha o Con deuda, con acceso directo a la ficha o cuotas de cada participante.',
      'Antes de viajar a un lugar sin señal, tocá "Preparar para Campamento" (en Inicio o en Campamentos). Eso descarga en el dispositivo la información clave para consultarla offline.',
      'En Inicio también tenés el panel de Alertas médicas con los teléfonos de emergencia listos para llamar con un toque.',
    ],
    consejo:
      'Verificá que el celular tenga batería y espacio libre, y probá abrir Inicio sin datos antes de salir para confirmar que la copia local está lista.',
    ruta: '/campamentos',
    rutaLabel: 'Ir a Campamentos',
    puedeNavegar: (caps) => caps.canManageCampamentos || caps.canViewCampamentos,
    palabrasClave: [
      'campamento',
      'modo campamento',
      'offline',
      'sin señal',
      'preparar',
      'alerta medica',
      'emergencia',
      'inscriptos',
      'salida',
    ],
  },
  {
    id: 'edu-avisos-calendario-biblioteca',
    perfil: 'educadores',
    categoria: 'Comunicación',
    titulo: 'Enviar Avisos con lecturas, Calendario y Biblioteca',
    resumen: 'Centralizá los comunicados oficiales, agendá el año y compartí archivos que quedan guardados.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'En Avisos tocá "Nuevo aviso". Elegí destinatarios (sección, grupo o usuarios puntuales), redactá el título y mensaje, y seleccioná canales (in-app, notificación push o email si están habilitados).',
      'Desde la pestaña Enviados podés abrir el detalle de lecturas para ver exactamente quién ya lo leyó y quién falta.',
      'En Calendario agendá actividades propias de tu rama o del grupo; se combinan automáticamente con campamentos, eventos, vencimientos y cumpleaños.',
      'En Biblioteca subí PDFs, imágenes o enlaces seguros (https://) para que familias y protagonistas los tengan ordenados y puedan guardarlos offline.',
    ],
    consejo:
      'Podés fijar una fecha de expiración en los avisos temporales para mantener limpia la bandeja de las familias.',
    ruta: '/avisos',
    rutaLabel: 'Ir a Avisos',
    puedeNavegar: (caps) => caps.canViewAvisos,
    palabrasClave: [
      'avisos',
      'lecturas',
      'push',
      'email',
      'calendario',
      'biblioteca',
      'subir archivo',
      'comunicado',
    ],
  },
  {
    id: 'edu-pases-organizacion',
    perfil: 'educadores',
    categoria: 'Ciclo anual',
    titulo: 'Pases por camada (30/06) y Organización del grupo',
    resumen: 'Gestioná el paso de rama con corte al 30 de junio y revisá herramientas de configuración y auditoría.',
    tiempoEstimado: '3 min',
    dispositivo: 'compu',
    pasos: [
      'Entrá a Pases. El sistema calcula las camadas sugeridas tomando la edad al 30 de junio del ciclo seleccionado (podés ajustar la fecha de corte si lo necesitás).',
      'Revisá los candidatos por camada y las solicitudes de pase entre secciones pendientes de aprobación.',
      'Para roles con acceso de administración, Organización reúne: Ramas y Unidades, Roles (permisos por alcance), Correo SMTP, Recordatorios automáticos e Historial de cambios (auditoría).',
      'Al comenzar cada año, el Asistente de apertura de ciclo (/organizacion?tab=apertura) ayuda a preparar pases, fichas médicas, cuotas y el comunicado inicial.',
    ],
    consejo:
      'Si necesitás cambiar los permisos de un colaborador o dar acceso a otra sección, se ajusta desde Organización → Roles sin depender de nombres fijos.',
    ruta: '/pases',
    rutaLabel: 'Ir a Pases',
    puedeNavegar: (caps) => caps.canViewPases,
    palabrasClave: [
      'pases',
      'camada',
      '30 de junio',
      'egreso',
      'organizacion',
      'roles',
      'permisos',
      'recordatorios',
      'auditoria',
      'historial',
      'apertura de ciclo',
    ],
  },

  // =========================================================================
  // COOPERADORA / TESORERÍA (7)
  // =========================================================================
  {
    id: 'coop-panorama-tesoreria',
    perfil: 'cooperadora',
    categoria: 'Panorama',
    titulo: 'Cómo está organizada Tesorería y el modo histórico',
    resumen: 'Conocé las 5 pestañas principales de Tesorería y cómo consultar años anteriores sin riesgo.',
    tiempoEstimado: '2 min',
    dispositivo: 'compu',
    pasos: [
      'Entrá a Tesorería desde el menú lateral. Las pestañas visibles dependen de los permisos asignados a tu cuenta.',
      'Cobranzas y Familias: cuentas por miembro/familia, registro de pagos presenciales, descuentos y envío de recibos.',
      'Comprobantes: bandeja de transferencias informadas por las familias para aprobar o rechazar.',
      'Planes y Conceptos: cuotas mensuales del ciclo y cobros puntuales (campamentos, afiliación, indumentaria, etc.).',
      'Caja, Bancos y Gastos + Cuadro de Resultados: movimientos diarios, saldos disponibles, traspasos entre cuentas y resumen anual de ingresos vs. egresos.',
    ],
    consejo:
      'Si cambiás el selector de Ciclo operativo a un año anterior, Tesorería pasa a modo solo lectura para que puedas revisar balances históricos sin modificar nada por accidente.',
    ruta: '/tesoreria',
    rutaLabel: 'Ir a Tesorería',
    puedeNavegar: (caps) => caps.canSeeTesoreriaGestion,
    palabrasClave: ['tesoreria', 'panorama', 'pestanas', 'ciclo', 'historico', 'permisos', 'caja'],
  },
  {
    id: 'coop-comprobantes',
    perfil: 'cooperadora',
    categoria: 'Cobranzas',
    titulo: 'Revisar, aprobar o rechazar Comprobantes de transferencia',
    resumen: 'Validá los pagos que suben las familias con su archivo adjunto para que se acrediten y generen recibo.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'Abrí Tesorería → Comprobantes (el número rojo en el menú te avisa cuántos están pendientes).',
      'Tocá un comprobante para ver los datos informados (familia/miembro, cargos incluidos, fecha, monto y cuenta destino) y abrir el adjunto.',
      'Contrastá el ingreso real en el homebanking o billetera virtual del grupo.',
      'Si coincide, aprobá el comprobante: se imputa el pago a los cargos correspondientes, ingresa el dinero en la cuenta elegida y la familia ve el recibo listo.',
      'Si falta información o no figura el ingreso, rechazalo indicando el motivo claro para que la familia pueda volver a enviarlo.',
    ],
    consejo:
      'Conviene definir un día fijo de la semana (por ejemplo, antes del sábado) para dejar la bandeja en cero y que los educadores vean el estado real.',
    ruta: '/tesoreria?sub=comprobantes',
    rutaLabel: 'Ir a Comprobantes',
    puedeNavegar: (caps) => caps.canSeeTesoreriaGestion,
    palabrasClave: [
      'comprobante',
      'transferencia',
      'aprobar',
      'rechazar',
      'conciliar',
      'banco',
      'mercadopago',
      'pago informado',
    ],
  },
  {
    id: 'coop-cobranzas-familias',
    perfil: 'cooperadora',
    categoria: 'Cobranzas',
    titulo: 'Cobranzas y Familias: pagos presenciales y descuentos',
    resumen: 'Buscá rápido a un miembro, cobrá en efectivo o transferencia, enviá recibos y administrá descuentos.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'En Tesorería → Cobranzas y Familias usá el buscador rápido (por nombre, apellido o DNI) o el botón "Cobrar a…".',
      'Seleccioná uno o varios cargos pendientes, elegí el método de pago (Efectivo, Transferencia u Otro) y la cuenta donde ingresa el dinero.',
      'Confirmá el cobro y enviá o descargá el recibo oficial al instante.',
      'Para grupos familiares con hermanos, editá el porcentaje o regla de descuento directamente desde la ficha de la familia.',
    ],
    consejo:
      'Cada vez que una comisión nueva asume la tesorería, usar el registro inmediato en la app evita depender de cuadernos sueltos o planillas desfasadas.',
    ruta: '/tesoreria?sub=cobranzas',
    rutaLabel: 'Ir a Cobranzas y Familias',
    puedeNavegar: (caps) => caps.canViewFamiliasTesoreria || caps.canCobrar,
    palabrasClave: [
      'cobranzas',
      'familias',
      'cobrar',
      'efectivo',
      'descuento',
      'beca',
      'hermano',
      'recibo',
    ],
  },
  {
    id: 'coop-planes-conceptos',
    perfil: 'cooperadora',
    categoria: 'Cuotas y conceptos',
    titulo: 'Planes mensuales y conceptos puntuales de cobro',
    resumen: 'Configurá cuotas mes a mes, prepará el ciclo nuevo y creá cargos extraordinarios.',
    tiempoEstimado: '3 min',
    dispositivo: 'compu',
    pasos: [
      'Abrí Tesorería → Planes y Conceptos.',
      'Creá o editá un plan de cuota mensual indicando monto, rubro contable, destinatarios y vencimiento.',
      'Activá o desactivá cada mes del año según el calendario operativo del grupo (desactivar un mes que ya estaba habilitado te va a pedir confirmación de impacto).',
      'Para cobros únicos (afiliación nacional, indumentaria, bonos o cuotas extraordinarias), cargalos como conceptos puntuales.',
      'Al iniciar un nuevo año, usá la herramienta de preparar planes del ciclo para replicar la configuración sin empezar de cero.',
    ],
    consejo:
      'Los cargos de campamentos configurados por confirmación se editan directamente desde el módulo Campamentos para mantener sincronizados los inscriptos.',
    ruta: '/tesoreria?sub=planes',
    rutaLabel: 'Ir a Planes y Conceptos',
    puedeNavegar: (caps) => caps.canGestionarPlanes || caps.canViewCuotas,
    palabrasClave: [
      'planes',
      'cuota mensual',
      'conceptos',
      'afiliacion',
      'meses',
      'preparar ciclo',
      'rubro',
    ],
  },
  {
    id: 'coop-caja-gastos-balance',
    perfil: 'cooperadora',
    categoria: 'Caja y balance',
    titulo: 'Caja, Bancos, Gastos, Traspasos y Cuadro de Resultados',
    resumen: 'Llevá el libro diario al día, administrá rubros y compartí reportes claros de fin de mes o fin de año.',
    tiempoEstimado: '3 min',
    dispositivo: 'compu',
    pasos: [
      'Entrá a Tesorería → Caja, Bancos y Gastos.',
      'Usá los botones de acción para registrar un Gasto, un Ingreso directo (que no proviene de cuotas) o un Traspaso entre cuentas (por ejemplo, de Caja Chica a Banco Principal).',
      'Creá o ajustá categorías desde el botón Rubros para que cada movimiento quede correctamente clasificado.',
      'Consultá el libro diario de cada cuenta para auditar saldos y verificar que coincidan con el efectivo físico y el banco.',
      'Abrí Cuadro de Resultados para ver el resumen de ingresos, egresos, resultado neto y disponibilidad total por cuenta.',
    ],
    consejo:
      'Siempre que retires efectivo del banco para caja chica (o viceversa), usá "Traspaso entre cuentas" en vez de cargar un gasto y un ingreso separados: así no inflás artificialmente el balance.',
    ruta: '/tesoreria?sub=caja-gastos',
    rutaLabel: 'Ir a Caja y Gastos',
    puedeNavegar: (caps) => caps.canSeeCajaContabilidad || caps.canRegistrarGastos,
    palabrasClave: [
      'caja',
      'banco',
      'gastos',
      'ingreso',
      'traspaso',
      'libro diario',
      'rubros',
      'balance',
      'cuadro de resultados',
    ],
  },
  {
    id: 'coop-eventos-pos-qr',
    perfil: 'cooperadora',
    categoria: 'Eventos económicos',
    titulo: 'Eventos: POS de venta rápida, Vales QR y liquidación de ganancias',
    resumen: 'Organizá polladas, rifas o ferias con control de stock, entrega escaneada con QR y ganancias automáticas.',
    tiempoEstimado: '3 min',
    dispositivo: 'ambos',
    pasos: [
      'Entrá a Eventos y creá una nueva campaña indicando fecha, productos, precios, stock y (si aplica) ganancia por unidad para las familias vendedoras.',
      'Dentro del evento tenés 3 pestañas: POS (venta rápida en el mostrador eligiendo cuenta de Efectivo o Transferencia), Pedidos y Vales QR, y Liquidación.',
      'Al vender o cargar un pedido, se generan los vales QR que las familias ven en Mi espacio → Mis Pedidos y Vales.',
      'El día del evento, usá el Escáner QR de la app para validar cada vale y evitar entregas duplicadas.',
      'Cuando finaliza el evento y todos los vales pagados fueron entregados, corré la acreditación desde Liquidación para acreditar las ganancias a favor de cada familia.',
    ],
    consejo:
      'Podés exportar el listado de pedidos y la liquidación a Excel (.xlsx) o CSV para armar las comandas de cocina o rendiciones.',
    ruta: '/eventos',
    rutaLabel: 'Ir a Eventos',
    puedeNavegar: (caps) => caps.canViewEventos,
    palabrasClave: [
      'eventos',
      'pos',
      'venta rapida',
      'pedidos',
      'vales qr',
      'liquidacion',
      'ganancias',
      'stock',
      'pollada',
      'rifa',
    ],
  },
  {
    id: 'coop-inventario',
    perfil: 'cooperadora',
    categoria: 'Intendencia',
    titulo: 'Inventario e intendencia: stock y lista de compras o arreglos',
    resumen: 'Llevá el registro de carpas, ollas y equipos del grupo y priorizá las compras o reparaciones.',
    tiempoEstimado: '2 min',
    dispositivo: 'ambos',
    pasos: [
      'Entrá a Inventario y elegí si querés ver los bienes de Grupo o de una Sección específica.',
      'En la pestaña de Stock cargá cada elemento con su categoría, ubicación y estado (Disponible, Prestado, En reparación o Baja).',
      'En la pestaña de Necesidades revisá los pedidos de compra, reposición o arreglo (incluidos los que los educadores enviaron desde Programa).',
      'Filtrá por prioridad para organizar las compras de la cooperadora y exportá el listado a Excel o CSV cuando necesites pedir presupuestos.',
    ],
    consejo:
      'Revisar las necesidades de Inventario antes de cada campamento grande evita corridas de último momento.',
    ruta: '/inventario',
    rutaLabel: 'Ir a Inventario',
    puedeNavegar: (caps) => caps.canViewInventario,
    palabrasClave: [
      'inventario',
      'intendencia',
      'stock',
      'carpas',
      'compras',
      'reparaciones',
      'necesidades',
      'exportar',
    ],
  },
];

export const FAQS_AYUDA: readonly FaqAyudaItem[] = [
  {
    id: 'faq-credenciales',
    perfiles: ['familias', 'protagonistas', 'educadores', 'cooperadora'],
    pregunta: '¿Cuál es mi usuario y mi contraseña para entrar por primera vez?',
    respuesta:
      'Tu usuario es siempre el DNI del miembro, escrito sin puntos ni espacios. La contraseña inicial provisoria te la entrega el grupo; apenas entrás por primera vez, el sistema te pide elegir una contraseña personal de al menos 8 caracteres distinta del DNI.',
    palabrasClave: ['usuario', 'dni', 'contraseña', 'clave', 'primera vez', 'entrar'],
  },
  {
    id: 'faq-olvide-clave',
    perfiles: ['familias', 'protagonistas', 'educadores', 'cooperadora'],
    pregunta: 'Olvidé mi contraseña, ¿cómo la recupero?',
    respuesta:
      'En la pantalla de inicio de sesión tocá "¿Olvidaste tu contraseña?" y escribí tu DNI. Si tenés un correo registrado en tu perfil, vas a recibir un enlace para elegir una clave nueva. Si no tenés correo cargado o no te llega el email, pedile a un educador de tu rama o a jefatura que la restablezca.',
    palabrasClave: ['olvide', 'recuperar', 'clave', 'contraseña', 'email', 'correo'],
  },
  {
    id: 'faq-varios-hijos',
    perfiles: ['familias', 'educadores', 'cooperadora'],
    pregunta: 'Tengo dos o más hijos en el grupo, ¿necesito otro celular o cerrar sesión todo el tiempo?',
    respuesta:
      'No. En la misma app podés guardar hasta 5 cuentas en el navegador o celular: abrí el menú de tu cuenta (barra lateral en compu o "Más" en celular) → "Cuentas en este navegador" → "Agregar otra cuenta". Después cambiás entre hermanos con un toque, y en Mi espacio → Mi familia ves todo resumido junto.',
    palabrasClave: ['hermanos', 'hijos', 'dos cuentas', 'varias cuentas', 'familia'],
  },
  {
    id: 'faq-sin-internet',
    perfiles: ['familias', 'protagonistas', 'educadores', 'cooperadora'],
    pregunta: '¿Funciona si no hay señal en la sede o en el campamento?',
    respuesta:
      'Sí, en las tareas clave. Las familias pueden completar el legajo aunque se corte internet (queda guardado como borrador local hasta volver a tener señal) y abrir archivos guardados offline de la Biblioteca. Los educadores pueden activar "Preparar para Campamento" (Modo Campamento) y tomar Asistencia sin señal: todo se sincroniza automáticamente cuando vuelve la conexión.',
    palabrasClave: ['sin internet', 'sin señal', 'offline', 'campamento', 'borrador', 'sincronizar'],
  },
  {
    id: 'faq-instalar-pwa',
    perfiles: ['familias', 'protagonistas', 'educadores', 'cooperadora'],
    pregunta: '¿Hace falta bajarla desde Play Store o App Store?',
    respuesta:
      'No. Es una aplicación web instalable (PWA): no ocupa espacio pesado ni necesita tienda. En Android tocás "Instalar app" desde Chrome; en iPhone abrís el enlace en Safari, tocás Compartir y elegís "Agregar a inicio".',
    palabrasClave: ['play store', 'app store', 'descargar', 'instalar', 'pwa', 'iphone', 'android'],
  },
  {
    id: 'faq-transferencia-estado',
    perfiles: ['familias', 'cooperadora'],
    pregunta: 'Ya informé una transferencia, ¿cómo sé cuándo fue aprobada?',
    respuesta:
      'En Mi espacio → Mis cuotas ves el estado del comprobante enviado. Mientras Tesorería revisa el ingreso en el banco aparece pendiente; cuando se aprueba, la cuota figura pagada y se habilita la descarga del recibo.',
    palabrasClave: ['transferencia', 'aprobada', 'pendiente', 'comprobante', 'recibo'],
  },
  {
    id: 'faq-ciclo-historico',
    perfiles: ['educadores', 'cooperadora'],
    pregunta: '¿Qué pasa si cambio el selector de Ciclo operativo a un año anterior?',
    respuesta:
      'La app muestra la información de ese año en modo histórico (solo lectura), con un aviso amarillo arriba para que nunca te confundas. No se puede editar ni cobrar nada ahí; cuando termines de consultar, tocá "Volver a" para regresar al año actual.',
    palabrasClave: ['ciclo', 'historico', 'año anterior', 'solo lectura', 'banner'],
  },
  {
    id: 'faq-permisos',
    perfiles: ['educadores', 'cooperadora'],
    pregunta: 'No veo una pestaña o sección que necesito usar, ¿qué hago?',
    respuesta:
      'Cada cuenta ve únicamente los módulos y secciones habilitados por sus permisos y alcance (propio, unidad o grupo completo). Si asumiste un nuevo cargo o colaborás en otra rama, avisale a Jefatura de Grupo para que revise tu asignación y permisos en Organización → Roles.',
    palabrasClave: ['permisos', 'no veo', 'acceso', 'rol', 'rama', 'organizacion', 'cooperadora'],
  },
];

export function obtenerPerfilesVisiblesAyuda(caps: Capabilities): PerfilAyuda[] {
  const perfiles: PerfilAyuda[] = ['familias', 'protagonistas'];

  const veEducadores =
    !caps.esPropio &&
    (caps.canViewMiembros ||
      caps.canTomarAsistencia ||
      caps.canVerAsistenciaUnidad ||
      caps.canViewPrograma ||
      caps.canViewProgresionUnidad ||
      caps.canViewLegajosModule ||
      caps.canViewPases ||
      caps.canViewOrganizacion);

  if (veEducadores) {
    perfiles.push('educadores');
  }

  const veCooperadora =
    caps.canSeeTesoreriaGestion || caps.canSellEventos || caps.canViewInventario;

  if (veCooperadora) {
    perfiles.push('cooperadora');
  }

  return perfiles;
}

export function detectarPerfilAyudaInicial(caps: Capabilities): PerfilAyuda {
  const visibles = obtenerPerfilesVisiblesAyuda(caps);
  const tienePermisosPedagogicos =
    caps.canTomarAsistencia ||
    caps.canEditProgresion ||
    caps.canEditPrograma ||
    caps.canExecutePases;

  if (visibles.includes('cooperadora') && !tienePermisosPedagogicos) {
    return 'cooperadora';
  }
  if (visibles.includes('educadores')) {
    return 'educadores';
  }
  return 'familias';
}

export function filtrarGuiasAyuda(
  guias: readonly GuiaAyudaItem[],
  opciones: {
    perfilesVisibles: readonly PerfilAyuda[];
    perfilActivo: PerfilAyuda;
    busqueda: string;
    categoria?: string;
  },
): GuiaAyudaItem[] {
  const { perfilesVisibles, perfilActivo, busqueda, categoria } = opciones;
  const visiblesSet = new Set<PerfilAyuda>(perfilesVisibles);
  const query = normalizarTextoBusqueda(busqueda);

  if (query.length > 0) {
    return guias.filter((guia) => {
      if (!visiblesSet.has(guia.perfil)) return false;
      const texto = normalizarTextoBusqueda(
        [
          guia.titulo,
          guia.resumen,
          guia.categoria,
          guia.consejo ?? '',
          ...guia.pasos,
          ...guia.palabrasClave,
        ].join(' '),
      );
      return texto.includes(query);
    });
  }

  return guias.filter((guia) => {
    if (!visiblesSet.has(guia.perfil) || guia.perfil !== perfilActivo) return false;
    if (categoria && categoria !== 'TODAS' && guia.categoria !== categoria) return false;
    return true;
  });
}

export function obtenerFaqsVisibles(
  perfilesVisibles: readonly PerfilAyuda[],
  perfilActivo: PerfilAyuda,
  busqueda: string,
): FaqAyudaItem[] {
  const visiblesSet = new Set<PerfilAyuda>(perfilesVisibles);
  const query = normalizarTextoBusqueda(busqueda);

  if (query.length > 0) {
    return FAQS_AYUDA.filter((faq) => {
      if (!faq.perfiles.some((p) => visiblesSet.has(p))) return false;
      const texto = normalizarTextoBusqueda(
        [faq.pregunta, faq.respuesta, ...faq.palabrasClave].join(' '),
      );
      return texto.includes(query);
    });
  }

  return FAQS_AYUDA.filter((faq) => faq.perfiles.includes(perfilActivo));
}
