# Prisma (`backend/prisma`)

## Overview
Defines the PostgreSQL relational schema (`schema.prisma`) for the Scout Group management platform and provides idempotent CLI/programmatic seeders for institutional branches, organizational units, RBAC permissions and roles, official 2026 PDF form templates, base progression catalogs, financial accounts/categories, and optional demo members. Migration history lives in `./migrations/` (excluded from direct README documentation). Note: `../prisma.config.ts` configures `prisma/schema.prisma`, `prisma/migrations`, and `tsx prisma/seed.ts`.

## Interface
- `[schema.prisma:datasource db]` — PostgreSQL datasource configured via `env("DATABASE_URL")` and `prisma-client-js` generator (`[schema.prisma:generator client]`)
- `[schema.prisma:enums]` — Domain enums: `TipoUnidad`, `AlcanceRol`, `EstadoEntrega`, `EstadoCargo`, `MetodoPago`, `TipoCuenta`, `EstadoSolicitudPase`, `TipoMovimientoFinanciero`, `TipoRubro`, `TipoEvento`, `EstadoEvento`, `EstadoPedidoEvento`, `EstadoTicketEvento`, `PrioridadAviso`, `DestinatarioAvisoTipo`, `EstadoCampamento`, `EstadoInscripcionCampamento`, `TipoActividadCalendario`, `AlcanceCumpleanosCalendario`, `ModoCumpleanosUsuario`, `EstadoComprobanteTransferencia`, `CategoriaRecursoBiblioteca`, `TipoRecursoBiblioteca`, `EstadoProgresoMiembro`, `EstadoMetaRover`
- `[schema.prisma:Organization & RBAC models]` — `Rama` (`ramas`), `UnidadOrganizativa` (`unidades_organizativas`), `GrupoFamiliar` (`grupos_familiares`), `Usuario` (`usuarios`), `Rol` (`roles`), `Permiso` (`permisos`), `RolPermiso` (`rol_permisos`), `AsignacionMiembro` (`asignaciones_miembro`), `SolicitudPase` (`solicitudes_pase`)
- `[schema.prisma:Forms & Legajos models]` — `PlantillaFormulario` (`plantillas_formulario`), `EntregaFormulario` (`entregas_formulario`)
- `[schema.prisma:Treasury & Accounting models]` — `ConceptoCuota` (`conceptos_cuota`), `ConceptoExcepcion` (`concepto_excepciones`), `CargoMiembro` (`cargos_miembro`), `Pago` (`pagos`), `PagoImputacion` (`pago_imputaciones`), `PlanCuotaMensual` (`planes_cuota_mensual`), `PlanCuotaExcepcion` (`plan_cuota_excepciones`), `CuentaFinanciera` (`cuentas_financieras`), `MovimientoFinanciero` (`movimientos_financieros`), `RubroContable` (`rubros_contables`), `Gasto` (`gastos`)
- `[schema.prisma:Economic Events models]` — `Evento` (`eventos`), `ItemEvento` (`items_evento`), `PedidoEvento` (`pedidos_evento`), `DetallePedidoEvento` (`detalles_pedido_evento`), `TicketEvento` (`tickets_evento`)
- `[schema.prisma:Comms, Calendar & Ops models]` — `ConfiguracionCorreo` (`configuracion_correo`), `Aviso` (`avisos`), `AvisoDestinatario` (`aviso_destinatarios`), `SuscripcionPush` (`suscripciones_push`), `Campamento` (`campamentos`), `CampamentoUnidad` (`campamento_unidades`), `CampamentoInscripcion` (`campamento_inscripciones`), `RegistroAuditoria` (`registros_auditoria`), `ReunionAsistencia` (`reuniones_asistencia`), `AsistenciaRegistro` (`asistencia_registros`), `ConfiguracionRecordatorios` (`configuracion_recordatorios`), `RecordatorioEnviado` (`recordatorios_enviados`), `NotaMiembro` (`notas_miembro`), `ConfiguracionCalendario` (`configuracion_calendario`), `ActividadCalendario` (`actividades_calendario`)
- `[schema.prisma:Storage & Library models]` — `ArchivoAdjunto` (`archivos_adjuntos`), `ComprobanteTransferencia` (`comprobantes_transferencia`), `RecursoBiblioteca` (`recursos_biblioteca`)
- `[schema.prisma:Personal Progression models]` — `EtapaProgresion` (`etapas_progresion`), `HitoProgresion` (`hitos_progresion`), `ProgresoMiembro` (`progreso_miembro`), `CartaExploracionMiembro` (`cartas_exploracion_miembro`), `ProgresoDesafioCarta` (`progreso_desafios_carta`), `AccionPropiaCarta` (`acciones_propias_carta`), `PlanPersonalRover` (`planes_personales_rover`), `MetaPlanPersonal` (`metas_plan_personal`), `ExperienciaRamaMiembro` (`experiencias_rama_miembro`), `InsigniaMiembro` (`insignias_miembro`)
- `[plantilla-oficial-2026.ts:ESQUEMA_CAMPOS_2026]` — Form field schema for minors (`destinatario: 'MENORES'`)
- `[plantilla-oficial-2026.ts:ESQUEMA_CAMPOS_ROVERS_2026]` — Form field schema for adult protagonists (`destinatario: 'MAYORES'`)
- `[plantilla-oficial-2026.ts:ESQUEMA_CAMPOS_EDUCADORES_2026]` — Health declaration schema for educators (`destinatario: 'EDUCADORES'`)
- `[plantilla-oficial-2026.ts:PLANTILLAS_OFICIALES_2026]` — Array of official 2026 templates (`LEGAJO_MENORES_2026`, `LEGAJO_ROVERS_2026`, `LEGAJO_EDUCADORES_2026`, `version: '2026.3'`, `cicloAnio: 2026`)
- `[plantilla-oficial-2026.ts:seedPlantillaOficial]` — `(prisma: PrismaClient) => Promise<number>`
- `[progresion-base.ts:seedProgresionBase]` — `(prisma: PrismaClient) => Promise<number>`
- `[seed-demo.ts:seedDemo]` — `(prisma: PrismaClient) => Promise<void>`
- `[seed.ts:main]` — Main database seed entrypoint invoked by `prisma db seed`
- `[seed-plantillas.ts]` — Standalone script invoking `seedPlantillaOficial` (`npm run prisma:seed:plantillas`)
- `[seed-progresion.ts]` — Standalone script invoking `seedProgresionBase` (`npm run prisma:seed:progresion`)

## Invariants
- `[schema.prisma:Usuario]` — `dni`, `recuperoTokenHash`, and `calendarioFeedToken` are unique; `emailContacto` is explicitly non-unique to support siblings sharing a family email.
- `[schema.prisma:PlantillaFormulario]` & `[schema.prisma:EntregaFormulario]` — Templates are unique on `[codigo, cicloAnio]`; member submissions are unique on `[usuarioId, plantillaId, cicloAnio]` with unique `hashVerificacion`.
- `[schema.prisma:Pago]` & `[schema.prisma:PagoImputacion]` — `claveIdempotencia` is unique on `pagos`; imputations are unique on `[pagoId, cargoId]`.
- `[schema.prisma:ConfiguracionCorreo]`, `[schema.prisma:ConfiguracionRecordatorios]`, `[schema.prisma:ConfiguracionCalendario]` — Singleton configuration rows with `@id @default(1)`.
- `[schema.prisma:ReunionAsistencia]` & `[schema.prisma:AsistenciaRegistro]` — At most one meeting per `[unidadId, fecha]` and one attendance record per `[reunionId, usuarioId]`.
- `[seed.ts:seedPermisos]` & `[seed.ts:seedRoles]` — Upsert `permisos` from `PERMISOS` (`CATALOGO_PERMISOS` in `../src/common/scope/permisos-catalogo.js`) and delete obsolete permission keys not present in `PERMISOS`.
- `[seed.ts:seedAdmin]` — Uses `SEED_ADMIN_DNI` (default `'11111111'`) and `SEED_ADMIN_PASSWORD` (defaults to `'scout2026'` outside production; throws an error if `NODE_ENV === 'production'` and `SEED_ADMIN_PASSWORD` is missing).
- `[plantilla-oficial-2026.ts:seedPlantillaOficial]` — Creates missing official 2026 templates (looked up by `codigo`) and updates `titulo`, `version`, `esquemaCamposJson`, and `mapeoPdfJson` only when the stored `version` is an older official one (`AAAA.N`); bump `version` to publish a change. Never deletes, pauses, or overwrites templates created or edited from the app.
- `[progresion-base.ts:seedProgresionBase]` — Idempotent per branch (`Lobatos`, `Scout`, `Caminante`, `Rover`); replaces existing branch stages only when they match legacy seed names (`esSeedAnterior`) or have zero milestones (`sinHitos`) AND have zero recorded `ProgresoMiembro` rows.
- `[seed-demo.ts:seedDemo]` — Throws if `NODE_ENV === 'production'` unless `ALLOW_DEMO_SEED === 'true'`.

## Side Effects
- `[seed.ts:main]` — Reads/writes `ramas`, `unidades_organizativas`, `permisos`, `roles`, `rol_permisos`, `usuarios`, `asignaciones_miembro`, `plantillas_formulario`, `cuentas_financieras`, `rubros_contables`, `etapas_progresion`, and `hitos_progresion` via `PrismaClient`; calls `bcrypt.hash` (10 rounds) for initial admin password; reads `SEED_ADMIN_*`, `SEED_CICLO_ANIO`, `NODE_ENV`, and `SEED_DEMO` environment variables; invokes `seedDemo` when `SEED_DEMO === 'true'`.
- `[seed-plantillas.ts]` & `[seed-progresion.ts]` — Load `.env` via `dotenv/config`, connect/disconnect `PrismaClient`, log status to stdout/stderr, and set `process.exitCode = 1` on error.
- `[seed-demo.ts:seedDemo]` — Creates `grupos_familiares`, `usuarios`, and `asignaciones_miembro` rows with `bcrypt.hash('scout2026', 10)` when not already present.

## Verification
- Run: `npm run typecheck && npm test`
