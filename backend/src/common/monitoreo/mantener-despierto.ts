/** Render duerme el plan gratuito tras 15 min sin tráfico entrante; pegarle a la URL pública cada 10 lo evita. */
const INTERVALO_MS = 10 * 60 * 1000;

/**
 * En Render (que define RENDER_EXTERNAL_URL) el backend se hace ping a sí mismo por su URL pública.
 * El cron de GitHub Actions no alcanza: GitHub descarta la mayoría de las ejecuciones cada 10 min.
 */
export function mantenerDespierto(urlExterna = process.env.RENDER_EXTERNAL_URL) {
  if (!urlExterna) return;
  const url = `${urlExterna.replace(/\/+$/, '')}/api/salud`;
  setInterval(() => {
    fetch(url, { signal: AbortSignal.timeout(30_000) }).catch(() => {});
  }, INTERVALO_MS).unref();
}
