# Cloudflare Worker — Cron diario de recordatorios

Ejecuta los recordatorios diarios de **Grupo Scout Juan XXIII** a las **09:00 ART** (`0 12 * * *` UTC) de forma confiable y **gratuita (sin tarjeta de crédito)**.

Antes de disparar `POST /api/tareas/recordatorios`, despierta el backend en Render Free consultando `GET /api/salud` con hasta 5 reintentos y pausa de 10 s entre intentos.

## Puesta en marcha (plan gratis)

1. Creá una cuenta gratuita en [Cloudflare](https://dash.cloudflare.com/) (no requiere tarjeta para Workers Free: hasta 100.000 requests/día).
2. Desde esta carpeta (`infra/cloudflare-cron`):
   ```bash
   npm install
   npx wrangler login
   ```
3. Configurá los dos secretos (deben coincidir con el backend en Render):
   ```bash
   npx wrangler secret put BACKEND_URL
   # Ejemplo: https://scout-app-vek5.onrender.com

   npx wrangler secret put CRON_SECRET
   # Mismo valor que CRON_SECRET en Render (mínimo 32 caracteres)
   ```
4. Desplegá el Worker:
   ```bash
   npm run deploy
   ```

## Prueba local y monitoreo

- Probar en local el disparador cron:
  ```bash
  npm run dev
  ```
  Luego abrir `http://localhost:8787/__scheduled?cron=0+12+*+*+*`.
- Ver logs en vivo:
  ```bash
  npm run tail
  ```
