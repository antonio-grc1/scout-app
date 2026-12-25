export interface PersonaAutorizadaRetiro {
  nombre: string;
  dni: string | null;
  telefono: string | null;
  vinculo: string;
  esProgenitorTutor: boolean;
}

function textoLimpio(val: unknown): string | null {
  if (val === undefined || val === null || typeof val === 'boolean' || Array.isArray(val)) {
    return null;
  }
  const s = String(val).trim();
  return s.length > 0 ? s : null;
}

function normalizarClaveNombre(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizarClaveDni(dni: string | null): string | null {
  if (!dni) return null;
  const soloDigitos = dni.replace(/\D/g, '');
  return soloDigitos.length >= 6 ? soloDigitos : null;
}

/**
 * Extrae las personas autorizadas a retirar a un menor combinando los datos fijos
 * del perfil y la ficha/legajo más reciente. Incluye primero las 3 autorizadas
 * explícitamente (`ret_persona1..3_*`) y luego Madre, Padre y Tutor/a.
 */
export function extraerAutorizadosRetiro(
  datosFijosJson?: Record<string, unknown> | null,
  snapshotLegajo?: Record<string, unknown> | null,
): PersonaAutorizadaRetiro[] {
  const fuentes: Record<string, unknown> = {
    ...(datosFijosJson ?? {}),
    ...(snapshotLegajo ?? {}),
  };

  const resultado: PersonaAutorizadaRetiro[] = [];
  const nombresVistos = new Set<string>();
  const dnisVistos = new Set<string>();

  const agregar = (item: PersonaAutorizadaRetiro) => {
    const nombreClave = normalizarClaveNombre(item.nombre);
    if (!nombreClave) return;
    const dniClave = normalizarClaveDni(item.dni);
    if (nombresVistos.has(nombreClave)) return;
    if (dniClave && dnisVistos.has(dniClave)) return;

    nombresVistos.add(nombreClave);
    if (dniClave) dnisVistos.add(dniClave);
    resultado.push(item);
  };

  // 1. Personas explícitamente autorizadas a retirar en la ficha
  for (const n of [1, 2, 3]) {
    const nombre = textoLimpio(fuentes[`ret_persona${n}_nombre`]);
    if (!nombre) continue;
    agregar({
      nombre,
      dni: textoLimpio(fuentes[`ret_persona${n}_dni`]),
      telefono: textoLimpio(fuentes[`ret_persona${n}_telefono`]),
      vinculo: textoLimpio(fuentes[`ret_persona${n}_caracter`]) ?? 'Autorizado/a',
      esProgenitorTutor: false,
    });
  }

  // 2. Progenitores / Tutor legal
  const progenitores = [
    { prefijo: 'madre', vinculo: 'Madre' },
    { prefijo: 'padre', vinculo: 'Padre' },
    { prefijo: 'tutor', vinculo: 'Tutor/a legal' },
  ];

  for (const p of progenitores) {
    const nombre = textoLimpio(fuentes[`${p.prefijo}_nombres`]);
    if (!nombre) continue;
    agregar({
      nombre,
      dni: textoLimpio(fuentes[`${p.prefijo}_dni`]),
      telefono: textoLimpio(fuentes[`${p.prefijo}_telefono`]),
      vinculo: p.vinculo,
      esProgenitorTutor: true,
    });
  }

  return resultado;
}
