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
  'condicion_salud_preexistente',
  'fecha_control_medico',
  'vacuna_quintuple',
  'vacuna_triple_celular',
  'vacuna_triple_acelular',
  'vacuna_doble_bacteriana',
  'no_tiene_vacunas_mencionadas',
  'no_sabe_vacunas',
  'ataques_panico_ansiedad',
  'ataques_panico_frecuencia',
  'diagnostico_salud_mental',
  'diagnostico_salud_mental_detalle',
  'recibe_tratamiento_salud_mental',
  'recibe_tratamiento_salud_mental_detalle',
  'miedo_fobia_excesivo',
  'miedo_fobia_detalle',
  'sit_hemorragias_nasales',
  'sit_sangrado_encias',
  'sit_dolor_cabeza',
  'sit_presion_alta',
  'sit_presion_baja',
  'sit_transfusiones',
  'sit_convulsiones',
  'sit_cirugias_ultimo_anio',
  'sit_internaciones_ultimo_anio',
  'sit_actividad_fisica',
  'tel_emergencia_obra_social',
  'comunicacion_educador_necesaria',
  'aclaraciones_tenencia_guarda',
  'ne_diagnostico',
  'ne_evolucion',
  'ne_medico_cabecera',
  'ne_medicacion',
  'ne_otros_antecedentes',
  'ne_medicamento_horarios',
  'ne_cud_vencimiento_prestacion',
  'ne_grupo_acompanante',
  'ne_terapias_previas',
  'ne_situaciones_estres_abordaje',
  'ne_descripcion_hijo_gustos_miedos',
  'ne_expectativas_familia',
]);

export function esClaveSalud(clave: string): boolean {
  return CLAVES_SALUD_DATOS_FIJOS.has(clave) || /^(ne_|vacuna_|sit_)/.test(clave);
}

/** Copia de `datosFijosJson` sin las claves de salud. Lo que no es un objeto se devuelve igual. */
export function quitarDatosSalud<T>(datos: T): T {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return datos;
  const res: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(datos as Record<string, unknown>)) {
    if (!esClaveSalud(k)) res[k] = v;
  }
  return res as T;
}

/** True si `entrante` cambia alguna clave de salud respecto de `actual`. */
export function cambiaDatosSalud(entrante: unknown, actual: unknown): boolean {
  if (!entrante || typeof entrante !== 'object' || Array.isArray(entrante)) return false;
  const previo =
    actual && typeof actual === 'object' && !Array.isArray(actual) ? (actual as Record<string, unknown>) : {};
  return Object.entries(entrante as Record<string, unknown>).some(
    ([k, v]) => esClaveSalud(k) && JSON.stringify(v ?? null) !== JSON.stringify(previo[k] ?? null),
  );
}
