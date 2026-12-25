-- Backfill complementario e idempotente para Ciclos de Programa
-- Asegura que roles administradores (roles.editar GLOBAL) y roles personalizados de rama
-- (p. ej. "Jefe de Rama" con asistencia.editar o progresion.editar) cuenten con los permisos.

INSERT INTO "permisos" ("clave", "descripcion") VALUES
  ('programa.ver', 'Programa de Rama: Solo lectura de ciclos y reuniones (Jefatura ve todas en solo lectura)'),
  ('programa.editar', 'Programa de Rama: Planificar ciclos y reuniones (solo educadores asignados a la sección)')
ON CONFLICT ("clave") DO UPDATE SET "descripcion" = EXCLUDED."descripcion";

-- Roles administradores globales (roles.editar GLOBAL) reciben programa.ver y programa.editar GLOBAL
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT DISTINCT rp."rol_id", p."id", 'GLOBAL'::"AlcanceRol"
FROM "rol_permisos" rp
JOIN "permisos" p_roles ON p_roles."id" = rp."permiso_id" AND p_roles."clave" = 'roles.editar'
CROSS JOIN "permisos" p
WHERE rp."alcance" = 'GLOBAL'
  AND p."clave" IN ('programa.ver', 'programa.editar')
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;

-- Roles de rama / educadores (no-PROPIO con asistencia.editar o progresion.editar) reciben programa.ver y programa.editar (UNIDAD)
INSERT INTO "rol_permisos" ("rol_id", "permiso_id", "alcance")
SELECT DISTINCT r."id", p."id",
  CASE
    WHEN p."clave" = 'programa.ver' THEN r."alcance_por_defecto"
    ELSE 'UNIDAD'::"AlcanceRol"
  END
FROM "roles" r
JOIN "permisos" p ON p."clave" IN ('programa.ver', 'programa.editar')
WHERE r."alcance_por_defecto" <> 'PROPIO'
  AND EXISTS (
    SELECT 1
    FROM "rol_permisos" rp
    JOIN "permisos" p_base ON p_base."id" = rp."permiso_id"
    WHERE rp."rol_id" = r."id"
      AND p_base."clave" IN ('asistencia.editar', 'progresion.editar')
  )
ON CONFLICT ("rol_id", "permiso_id") DO NOTHING;
