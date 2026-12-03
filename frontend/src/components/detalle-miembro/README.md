# Detalle de Miembro (`detalle-miembro`)

## Overview
Provides the modular tab views, shared family/notes blocks, and assignment timeline subcomponents used inside the member dossier (`Expediente`) to inspect and manage personal profile data, branch/role assignments, account security, medical/authorization forms, internal notes, and treasury charges/payments.

## Interface
- `[BloqueGrupoFamiliar.tsx:BloqueGrupoFamiliar]` — Exported `React.FC<BloqueGrupoFamiliarProps>` shared component rendering the member's family group name, sibling discount percentage badge, family members list, and quick link/edit/unlink actions.
- `[BloqueNotasMiembro.tsx:BloqueNotasMiembroProps]` — Exported interface defining internal notes state and callbacks (`notas`, `notasNoDisponibles`, `puedeGestionarNotas`, `guardandoNota`, `eliminandoNotaId`, `onAgregarNota`, `onEliminarNota`).
- `[BloqueNotasMiembro.tsx:BloqueNotasMiembro]` — Exported `React.FC<BloqueNotasMiembroProps>` rendering private staff-only internal notes with creation form (`MAX_CARACTERES_NOTA = 2000`) and deletion confirmation.
- `[PestanaCuotasTesoreria.tsx:CargoEditando]` — Exported interface for inline editing of a member charge/fee (`id`, `nombreConcepto`, `esIndividual`, `montoOriginal`, `montoDescuento`, `fechaVencimiento`).
- `[PestanaCuotasTesoreria.tsx:PagoEditando]` — Exported interface for inline editing of a registered payment (`id`, `metodoPago: 'EFECTIVO' | 'TRANSFERENCIA' | 'OTRO'`, `referenciaComprobante`, `observaciones`).
- `[PestanaCuotasTesoreria.tsx:PestanaCuotasTesoreriaProps]` — Exported props interface for `PestanaCuotasTesoreria`.
- `[PestanaCuotasTesoreria.tsx:PestanaCuotasTesoreria]` — Exported `React.FC<PestanaCuotasTesoreriaProps>` rendering the member's financial summary, manual credit balance adjustment form, `BloqueGrupoFamiliar`, active/cancelled charges list with inline editor, and payment history with inline editor and receipt actions.
- `[PestanaDatosMiembro.tsx:FormDatosMiembro]` — Exported interface defining editable member personal, contact, family, health/diet, and active status fields.
- `[PestanaDatosMiembro.tsx:PestanaDatosMiembroProps]` — Exported props interface for `PestanaDatosMiembro`.
- `[PestanaDatosMiembro.tsx:PestanaDatosMiembro]` — Exported `React.FC<PestanaDatosMiembroProps>` rendering the member profile form/read-only view, sticky unsaved-changes bar, `BloqueGrupoFamiliar`, `TrayectoriaMiembro` timeline, optional `BloqueNotasMiembro`, and permanent delete action for inactive members.
- `[PestanaLegajosFichas.tsx:PestanaLegajosFichasProps]` — Exported props interface for `PestanaLegajosFichas`.
- `[PestanaLegajosFichas.tsx:PestanaLegajosFichas]` — Exported `React.FC<PestanaLegajosFichasProps>` rendering applicable document selector, medical/authorization form status, action buttons (validate physical copy, preview/download PDF, open editor), `VisorFichaMiembro`, or `DynamicFormRenderer` when editing.
- `[PestanaPaseRol.tsx:PestanaPaseRolProps]` — Exported props interface defining role transfer/addition parameters.
- `[PestanaPaseRol.tsx:PestanaPaseRol]` — Exported `React.FC<PestanaPaseRolProps>` for transferring a member's branch/role (`MUDAR`), assigning additional roles (`AGREGAR`), and closing active secondary roles.
- `[PestanaSeguridad.tsx:PestanaSeguridadProps]` — Exported props interface with `miembro`, `reseteandoClave`, optional `claveTemporalGenerada`, and `onResetClave`.
- `[PestanaSeguridad.tsx:PestanaSeguridad]` — Exported `React.FC<PestanaSeguridadProps>` for generating a temporary random password (displayed once or sent exclusively by email) and invalidating active sessions.
- `[TrayectoriaMiembro.tsx:TrayectoriaMiembroProps]` — Exported props interface with optional `asignaciones?: AsignacionHistorial[]`.
- `[TrayectoriaMiembro.tsx:TrayectoriaMiembro]` — Exported `React.FC<TrayectoriaMiembroProps>` collapsible timeline component displaying a member's historical and active assignments.

## Invariants
- `[BloqueNotasMiembro.tsx:BloqueNotasMiembro]` — Enforces `MAX_CARACTERES_NOTA = 2000` on note input, ignores empty trimmed submissions or any submission while `guardandoNota` is `true`, and requires confirmation via `useConfirmar` before invoking `onEliminarNota`.
- `[PestanaCuotasTesoreria.tsx:tipoAjusteSaldo]` — Manual balance adjustment amount input enforces `min=0` when `tipoAjusteSaldo === 'FIJAR'` and `min=0.01` when `'CARGAR'` or `'DESCONTAR'`.
- `[PestanaCuotasTesoreria.tsx:pendiente]` — Charge pending amount is clamped to non-negative via `Math.max(0, Number(c.montoFinal) - Number(c.montoPagado))`.
- `[PestanaCuotasTesoreria.tsx:puedeCobrar]` — Per-charge collect action is only enabled when `puedeCobrarCuotas` is `true` and `c.estado !== 'PAGADO'` and `c.estado !== 'ANULADO'`.
- `[PestanaDatosMiembro.tsx:campos]` — Identity fields require `puedeEditarIdentidad`; contact fields require `puedeEditarContacto`; allergy/diet fields require `puedeEditarSalud`. Permanent deletion renders only when `!miembro?.activo && puedeEliminarDefinitivo`.
- `[PestanaLegajosFichas.tsx:esPendiente]` — Physical form validation button (`Recibir papel`) only renders when `ent?.estado === 'PENDIENTE_FIRMA_FISICA'` and `puedeValidarFisico` is `true`.
- `[PestanaPaseRol.tsx:PestanaPaseRol]` — Active role closure button (`Cerrar rol`) renders only when `asignacionesActivas.length > 1` and `onCerrarAsignacion` is provided; non-global actors are restricted to `'RAMA'` destinations and permitted progression branches via `obtenerRamasPermitidasParaPase`.
- `[PestanaSeguridad.tsx:PestanaSeguridad]` — Email-only password reset button is disabled when `!miembro?.emailContacto`.
- `[TrayectoriaMiembro.tsx:TrayectoriaMiembro]` — Assignment history is sorted with active assignments first, then descending by `fechaInicio` and `id`.

## Side Effects
- `[PestanaCuotasTesoreria.tsx:descargarReciboPago]` — Triggers PDF receipt download via `descargarReciboPago` and delegates WhatsApp/email receipt delivery to `BotonesEnvioRecibo`; all other mutations are delegated via callback props.
- `[PestanaSeguridad.tsx:copiarClave]` — Writes `claveTemporalGenerada` to `navigator.clipboard` when the user clicks copy.

## Verification
- Run: `npm run build && npm run lint && npm test`
