# Auth (`backend/src/auth`)

## Overview
Provides DNI-based user authentication, HttpOnly cookie JWT session issuance and revocation (`tokenVersion`), sliding-window rate limiting on public auth endpoints, self-service password change and email token recovery/reset, current user session lookup, and scope-enforced administrative password resets.

## Interface
- `[auth.dto.ts:LoginSchema]` / `[auth.dto.ts:LoginDto]` — `{ dni, password }`
- `[auth.dto.ts:CambiarClaveSchema]` / `[auth.dto.ts:CambiarClaveDto]` — Accepts `{ claveActual?, passwordActual?, claveNueva?, passwordNueva? }`, transforms to `{ claveActual, claveNueva }`
- `[auth.dto.ts:RecuperarClaveSchema]` / `[auth.dto.ts:RecuperarClaveDto]` — `{ dni }`
- `[auth.dto.ts:RestablecerClaveSchema]` / `[auth.dto.ts:RestablecerClaveDto]` — `{ token, claveNueva }`
- `[auth.dto.ts:ResetearClaveSchema]` / `[auth.dto.ts:ResetearClaveDto]` — Optional `{ soloPorCorreo?: boolean }` (defaults `false`)
- `[auth.module.ts:AuthModule]` — Registers global `JwtModule` (`secret: env.JWT_SECRET`, `expiresIn: env.JWT_EXPIRES_IN`), `AuthController`, `AuthService` (exported), and `LoginRateLimitGuard`
- `[login-rate-limit.guard.ts:LoginRateLimitGuard]` — `@Injectable()` `CanActivate` sliding-window in-memory rate limiter
- `[auth.controller.ts:AuthController]` — `@Controller('auth')`
- `[auth.controller.ts:AuthController.login]` — `POST /auth/login` (`@Public`, `@UseGuards(LoginRateLimitGuard)`, `@HttpCode(200)`)
- `[auth.controller.ts:AuthController.logout]` — `POST /auth/logout` (`@Public`, `@HttpCode(200)`)
- `[auth.controller.ts:AuthController.cambiarClave]` / `[auth.controller.ts:AuthController.cambiarPassword]` — `POST /auth/cambiar-clave` & `POST /auth/cambiar-password` (`@PermitirClavePendiente`, `@HttpCode(200)`)
- `[auth.controller.ts:AuthController.me]` / `[auth.controller.ts:AuthController.perfil]` — `GET /auth/me` & `GET /auth/perfil` (`@PermitirClavePendiente`)
- `[auth.controller.ts:AuthController.recuperarClave]` — `POST /auth/recuperar-clave` (`@Public`, `@UseGuards(LoginRateLimitGuard)`, `@HttpCode(200)`)
- `[auth.controller.ts:AuthController.restablecerClave]` — `POST /auth/restablecer-clave` (`@Public`, `@UseGuards(LoginRateLimitGuard)`, `@HttpCode(200)`)
- `[auth.controller.ts:AuthController.resetearClave]` — `POST /auth/usuarios/:id/resetear-clave` (`@RequirePermission('padron.editar')`, `@Auditar({ entidad: 'Usuario', accion: 'RESETEAR_CLAVE' })`, `@HttpCode(200)`, `ParseIntPipe`)
- `[auth.service.ts:SesionResponse]` — `{ accessToken, requiereCambioClave, usuario: { id, dni, nombre, apellido, tipoMiembro? }, asignaciones: AsignacionToken[] }`
- `[auth.service.ts:AuthService]` — `login`, `cambiarClave`, `recuperarClave`, `restablecerClave`, `resetearClave`, `logout`, `perfil`

## Invariants
- `[auth.dto.ts:CambiarClaveSchema]` & `[auth.dto.ts:RestablecerClaveSchema]` — New password must be 8..200 chars; `CambiarClaveSchema` requires `claveActual !== claveNueva` when `claveActual` is non-empty.
- `[auth.service.ts:DUMMY_HASH]` — Module-level bcrypt hash (`BCRYPT_ROUNDS = 10`) used during `login` when `usuario` does not exist to prevent timing-based user enumeration.
- `[auth.service.ts:AuthService.login]` — Throws `UnauthorizedException('DNI o contraseña incorrectos')` if `!usuario`, password mismatch, or `!usuario.activo`.
- `[auth.service.ts:AuthService.cambiarClave]` — Requires `claveActual` unless `usuario.requiereCambioClave` is true; rejects matching old password or password equal to `usuario.dni`; clears `requiereCambioClave` and increments `tokenVersion`.
- `[auth.service.ts:AuthService.recuperarClave]` — Anti-enumeration: always returns the same generic message whether `dni` exists, has an email, or `MailerService` is unavailable; stores SHA-256 hash (`recuperoTokenHash`) of a 32-byte random token expiring in 30 minutes (`RECUPERO_VIGENCIA_MS`).
- `[auth.service.ts:AuthService.restablecerClave]` — Consumes `recuperoTokenHash` atomically via `updateMany` with `recuperoExpiraEn >= now`, rejects passwords equal to `usuario.dni`, clears `requiereCambioClave`, and increments `tokenVersion`.
- `[auth.service.ts:AuthService.resetearClave]` — Forbids resetting own account (`usuarioId === actor.sub`), filters target by `filtroUsuariosPorAlcance(alcance)`, forbids non-`GLOBAL` actors from resetting `GLOBAL` targets or targets with `UNIDAD` assignments outside `alcance.unidadIds`, enforces `assertActorDominaObjetivo`, and generates a random temporary password via `generarClaveTemporal()`. If `soloPorCorreo` is true, email delivery must succeed before updating `passwordHash` and `tokenVersion`.
- `[login-rate-limit.guard.ts:LoginRateLimitGuard]` — Enforces sliding-window limits per route (`30`/min per IP, `10`/min per IP+DNI, `10`/min per DNI, `30`/15min per DNI; evicts expired entries when tracked keys reach `10_000`), throwing HTTP `429` (`TOO_MANY_REQUESTS`).
- `[auth.controller.ts:AUTH_COOKIE_OPTIONS]` — Sets JWT in HttpOnly cookie `AUTH_COOKIE_NAME` (`scout_access_token`, `sameSite: 'lax'`, `secure: NODE_ENV === 'production'`, `maxAge: 7d`) and omits `accessToken` from the JSON response body.

## Side Effects
- `[auth.service.ts:DUMMY_HASH]` — Executes synchronous `bcrypt.hashSync` at module load time.
- `[auth.service.ts:AuthService]` — Reads/updates `prisma.usuario` (`passwordHash`, `requiereCambioClave`, `tokenVersion`, `recuperoTokenHash`, `recuperoExpiraEn`), signs JWTs via `JwtService.signAsync`, and dispatches recovery/temporary-password emails via `MailerService`.
- `[auth.controller.ts]` — Sets or clears the `scout_access_token` cookie on Express `Response`.
- `[login-rate-limit.guard.ts:LoginRateLimitGuard]` — Mutates in-memory `intentosPorClave` map on auth requests.

## Verification
- Run: `npm run typecheck && npm test`
