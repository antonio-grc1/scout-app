/**
 * Claves de `Usuario.datosFijosJson` con datos de salud. Es la única lista: el legajo las copia al
 * perfil, el padrón las oculta a quien no tiene `legajos.ver` sobre el miembro y editarlas en otro
 * miembro exige `legajos.editar`.
 */
export const CLAVES_SALUD_DATOS_FIJOS: ReadonlySet<string> = new Set([
  'grupo_sanguineo',
  'factor_rh',
  'peso_kg',
  'talla_m',
  'alergias',
  'alergias_detalle',
  'sufre_alergia',
  'alergias_tipos',
  'sufre_alergia_detalle',
  'enfermedades_cronicas',
  'enfermedades_cronicas_detalle',
  'enfermedad_cronica',
  'condiciones_medicas_tipos',
  'enfermedad_cronica_detalle',
  'medicacion_habitual',
  'medicacion_habitual_detalle',
  'toma_medicacion',
  'medicacion_tipos',
  'toma_medicacion_detalle',
  'tratamientos_actuales',
  'requiere_tratamiento',
  'requiere_tratamiento_detalle',
  'dieta_especial',
  'dieta_especial_detalle',
  'regimen_dietario',
  'regimen_dietario_tipos',
  'regimen_dietario_detalle',
  'tiene_cud',
  'esta_anticoagulado',
  'anticoagulado_droga',
  'sit_cualquier_actividad_fisica',
  'sit_actividad_fisica_no_especifique',
  'vacunas_completas',
  'observaciones_medicas',
  'medico_cabecera_nombre',
  'medico_cabecera_telefono',
]);

/** Copia de `datosFijosJson` sin las claves de salud. Lo que no es un objeto se devuelve igual. */
export function quitarDatosSalud<T>(datos: T): T {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return datos;
  const res: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(datos as Record<string, unknown>)) {
    if (!CLAVES_SALUD_DATOS_FIJOS.has(k)) res[k] = v;
  }
  return res as T;
}

/** True si `entrante` cambia alguna clave de salud respecto de `actual`. */
export function cambiaDatosSalud(entrante: unknown, actual: unknown): boolean {
  if (!entrante || typeof entrante !== 'object' || Array.isArray(entrante)) return false;
  const previo =
    actual && typeof actual === 'object' && !Array.isArray(actual) ? (actual as Record<string, unknown>) : {};
  return Object.entries(entrante as Record<string, unknown>).some(
    ([k, v]) => CLAVES_SALUD_DATOS_FIJOS.has(k) && JSON.stringify(v ?? null) !== JSON.stringify(previo[k] ?? null),
  );
}
