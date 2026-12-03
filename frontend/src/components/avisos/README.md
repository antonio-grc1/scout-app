# Avisos (`avisos`)

## Overview
Provides UI configuration constants and Web Push opt-in/opt-out components (`BannerActivarPush` and `InvitacionAlertasPush`) used to manage device push notification subscriptions for group announcements.

## Interface
- `[avisosUi.ts:PRIORIDAD_AVISO_CONFIG]` — Record mapping `PrioridadAviso` (`NORMAL`, `IMPORTANTE`, `URGENTE`) to `{ label, badgeClass, borderClass }` styling tokens.
- `[avisosUi.ts:DESTINATARIO_AVISO_LABELS]` — Record mapping `DestinatarioAvisoTipo` (`TODOS`, `PROTAGONISTAS`, `EDUCADORES`, `USUARIOS`) to human-readable audience labels.
- `[BannerActivarPush.tsx:BannerActivarPush]` — Exported `React.FC<BannerActivarPushProps>` (`variante?: 'banner' | 'compacto'`, `permitirDesactivar?: boolean`) displaying push subscription status, iOS install instructions, server VAPID warning for admins, or activate/deactivate controls.
- `[InvitacionAlertasPush.tsx:InvitacionAlertasPush]` — Exported `React.FC` sheet `Drawer` prompting users to enable push alerts after a `1500ms` delay (`DEMORA_MS`) on entry.

## Invariants
- `[BannerActivarPush.tsx:BannerActivarPush]` — Checks `!push.pushHabilitado` (rendering the missing `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` info banner only when `variante === 'banner'` and `(caps.canEditOrganizacion || caps.canSendAvisosGlobales)` is `true`) and `push.iosSinInstalar` (rendering iOS install instructions) before returning `null` when `!push.soportado` or `push.cargando`.
- `[BannerActivarPush.tsx:BannerActivarPush]` — Active subscription banner with deactivation button only renders when `permitirDesactivar` is `true` and requires confirmation via `useConfirmar`.
- `[InvitacionAlertasPush.tsx:InvitacionAlertasPush]` — Never opens if `push.cargando` is `true`, push is disabled, already subscribed, non-iOS browser is unsupported (`!push.soportado`) or permission is not `'default'` (except `push.iosSinInstalar`), already shown in the current session (`yaMostradaEnEstaSesion`), or deferred via `estaPospuesta()`.

## Side Effects
- `[BannerActivarPush.tsx:BannerActivarPush]` — Invokes `push.activar` and `push.desactivar` from `useAlertasPush` (mutating browser `PushManager` subscriptions and server push endpoints).
- `[InvitacionAlertasPush.tsx:posponer]` — Persists a 3-day snooze timestamp (`DIAS_POSPUESTA = 3`) under `localStorage` key `'alertas-push-invitacion-pospuesta'` (`CLAVE_POSPUESTA`) and sets module-level `yaMostradaEnEstaSesion = true`.

## Verification
- Run: `npm run build && npm run lint && npm test`
