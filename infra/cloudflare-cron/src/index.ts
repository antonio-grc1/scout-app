export interface Env {
  BACKEND_URL: string;
  CRON_SECRET: string;
}

const MAX_INTENTOS_WAKEUP = 5;
const TIMEOUT_WAKEUP_MS = 25_000;
const PAUSA_WAKEUP_MS = 10_000;
const TIMEOUT_RECORDATORIOS_MS = 60_000;

function dormir(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function despertarBackend(baseUrl: string): Promise<void> {
  for (let intento = 1; intento <= MAX_INTENTOS_WAKEUP; intento++) {
    try {
      const res = await fetch(`${baseUrl}/api/salud`, {
        method: 'GET',
        signal: AbortSignal.timeout(TIMEOUT_WAKEUP_MS),
      });
      if (res.ok) {
        await res.body?.cancel().catch(() => {});
        console.log(`Backend activo en intento ${intento}/${MAX_INTENTOS_WAKEUP}`);
        return;
      }
      await res.body?.cancel().catch(() => {});
      console.warn(`Intento ${intento} a /api/salud devolvió HTTP ${res.status}`);
    } catch (err) {
      console.warn(
        `Intento ${intento} a /api/salud falló: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    if (intento < MAX_INTENTOS_WAKEUP) {
      await dormir(PAUSA_WAKEUP_MS);
    }
  }
  throw new Error('El backend no respondió a /api/salud después de varios intentos.');
}

async function ejecutarRecordatorios(env: Env): Promise<void> {
  const baseUrl = (env.BACKEND_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl) {
    throw new Error('Falta configurar el secreto BACKEND_URL.');
  }
  if (!env.CRON_SECRET) {
    throw new Error('Falta configurar el secreto CRON_SECRET.');
  }

  await despertarBackend(baseUrl);

  const res = await fetch(`${baseUrl}/api/tareas/recordatorios`, {
    method: 'POST',
    headers: {
      'X-Cron-Secret': env.CRON_SECRET,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(TIMEOUT_RECORDATORIOS_MS),
  });

  const texto = await res.text();
  if (!res.ok) {
    throw new Error(`POST /api/tareas/recordatorios falló (HTTP ${res.status}): ${texto.slice(0, 300)}`);
  }

  console.log('Recordatorios ejecutados correctamente:', texto);
}

export default {
  async scheduled(
    _controller: { scheduledTime: number; cron: string },
    env: Env,
    ctx: { waitUntil: (promise: Promise<unknown>) => void },
  ): Promise<void> {
    ctx.waitUntil(ejecutarRecordatorios(env));
  },

  async fetch(): Promise<Response> {
    return new Response('Not Found', { status: 404 });
  },
};
