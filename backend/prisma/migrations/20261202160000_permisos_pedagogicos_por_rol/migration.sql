-- Las migraciones de módulos nuevos (asistencia, biblioteca, progresión) copiaron cada permiso a
-- todos los roles con su alcance por defecto (el más amplio del rol) y encadenaron los de edición:
-- campamentos.editar -> asistencia.editar -> progresion.editar. Así, roles administrativos con
-- alcance GLOBAL terminaron viendo y validando la progresión y la asistencia de todo el grupo.
-- Se quitan los que no corresponden a cada rol estándar. La progresión y asistencia propias siguen
-- disponibles para todos por autogestión.

-- Tomar lista y validar progresión es tarea de educadores de rama y de Jefatura.
DELETE FROM "rol_permisos" rp
USING "roles" r, "permisos" p
WHERE rp."rol_id" = r."id"
  AND rp."permiso_id" = p."id"
  AND r."nombre" IN ('Tesorero', 'Organizador de Eventos', 'Educador Sin Rama', 'Secretaría / Legajos')
  AND p."clave" IN ('progresion.editar', 'asistencia.editar');

-- Tesorería y Eventos no consultan la progresión ni la asistencia de terceros.
DELETE FROM "rol_permisos" rp
USING "roles" r, "permisos" p
WHERE rp."rol_id" = r."id"
  AND rp."permiso_id" = p."id"
  AND r."nombre" IN ('Tesorero', 'Organizador de Eventos')
  AND p."clave" IN ('progresion.ver', 'asistencia.ver');

-- Educador Sin Rama es un perfil de lectura (más legajos): consulta la biblioteca, no la gestiona.
DELETE FROM "rol_permisos" rp
USING "roles" r, "permisos" p
WHERE rp."rol_id" = r."id"
  AND rp."permiso_id" = p."id"
  AND r."nombre" = 'Educador Sin Rama'
  AND p."clave" = 'biblioteca.editar';
