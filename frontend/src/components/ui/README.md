# UI Primitives (`ui`)

## Overview
Provides reusable design-system primitives (`Badge`, `BotonExportar`, `BotonVerContrasena`, `BrandLogo`, `Button`, `ConfirmImpactDialog`, `Drawer`, `EmptyState`, `Input`, `Select`, `Textarea`, `KpiCard`, `SegmentedTabs`, `Skeleton`, `SkeletonPagina`, `SkeletonExpediente`, `ToastGlobal`) styled with semantic design tokens and zero glow effects on interactive buttons.

## Interface
- `[index.ts:Button]` — Re-exports `Button` and `ButtonProps` from `./Button`.
- `[index.ts:BrandLogo]` — Re-exports `BrandLogo` and `BrandLogoProps` from `./BrandLogo`.
- `[index.ts:Badge]` — Re-exports `Badge` and `BadgeProps` from `./Badge`.
- `[index.ts:Input]` — Re-exports `Input`, `Select`, `Textarea`, `InputProps`, `SelectProps`, and `TextareaProps` from `./Input`.
- `[index.ts:BotonExportar]` — Re-exports `BotonExportar`, `BotonExportarProps`, `OpcionExportacionExtra`, and `SeccionExportacionExtra` from `./BotonExportar`.
- `[index.ts:Drawer]` — Re-exports `Drawer` and `DrawerProps` from `./Drawer` (slide-over desktop / bottom sheet mobile / centered modal connected to `useModalOverlay`).
- `[index.ts:ConfirmImpactDialog]` — Re-exports `ConfirmImpactDialog` and `ConfirmImpactDialogProps` from `./ConfirmImpactDialog`.
- `[index.ts:KpiCard]` — Re-exports `KpiCard` and `KpiCardProps` from `./KpiCard`.
- `[index.ts:SegmentedTabs]` — Re-exports `SegmentedTabs`, `SegmentedTabsProps`, and `SegmentedTabItem` from `./SegmentedTabs`.
- `[index.ts:Skeleton]` — Re-exports `Skeleton`, `SkeletonPagina`, `SkeletonExpediente`, and `SkeletonProps` from `./Skeleton`.
- `[index.ts:EmptyState]` — Re-exports `EmptyState` and `EmptyStateProps` from `./EmptyState`.
- `[AvatarMiembro.tsx:AvatarMiembro]` — Member profile photo (versioned URL from `fotoArchivoId`) or initials fallback. With a photo and `ampliable` (default `true`) it is a button that opens `VisorFotoMiembro` with one tap, stopping the click so clickable rows/cards don't open the record; `accionVisor` adds an action under the enlarged photo (e.g. "Cambiar foto").
- `[VisorFotoMiembro.tsx:VisorFotoMiembro]` — Full-screen enlarged photo (WhatsApp-style) via portal and `useModalOverlay`: closes on backdrop tap, X, Escape or the browser/phone Back button.
- `[BotonVerContrasena.tsx:BotonVerContrasena]` — Exported `React.FC<BotonVerContrasenaProps>` toggle button for showing/hiding password inputs.
- `[ToastGlobal.tsx:ToastGlobal]` — Exported `React.FC` rendering global portal toast notifications (`z-[600]`) with pause-on-hover/focus countdown bar and optional undo/action button.

## Invariants
- `[KpiCard.tsx:KpiCard]` — On phones the card is compact (`p-3`) and hides its `hint`: KPIs are a glance and the hints used to push the real content below the first screen.
- `[Button.tsx:Button]` — Defaults `type` to `'button'`; disables while `disabled || loading`; enforces flat crisp controls (`shadow-none`) using CSS design tokens with `asChild` polymorphic support.
- `[Drawer.tsx:Drawer]` — Registers with `useModalOverlay` (with optional `onEscape` and `manejarHistorial`) and renders via `createPortal` into `document.body` so `Escape` and browser back dismiss cleanly without breaking body scroll lock counts.
- `[SegmentedTabs.tsx:SegmentedTabs]` — Implements WAI-ARIA `tablist`/`tab` keyboard navigation (`ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End`) and horizontal overflow detection via `ResizeObserver`.
- `[ToastGlobal.tsx:ToastGlobal]` — Renders `null` when `toast` is `null`; progress bar interpolates over `toast.duracionMs || 4000` ms and pauses on hover/focus.

## Side Effects
- `[BotonExportar.tsx:BotonExportar]` — Registers `keydown` / `mousedown` listeners while menu is open and reports export errors via `useToastStore`.
- `[Drawer.tsx:Drawer]` / `[ToastGlobal.tsx:ToastGlobal]` — Render into `document.body` via `createPortal`; `Drawer` manages overlay stack/history through `useModalOverlay`.

## Verification
- Run: `npm run build && npm run lint && npm test`
