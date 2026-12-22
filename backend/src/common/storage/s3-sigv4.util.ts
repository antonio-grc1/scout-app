import { createHash, createHmac } from 'node:crypto';

export interface ConfigS3 {
  endpoint: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
  region: string;
}

const TIMEOUT_S3_MS = 30_000;

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

function codificarRfc3986(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function codificarKeyS3(key: string): string {
  return key
    .replace(/^\/+/, '')
    .split('/')
    .map((segmento) => codificarRfc3986(segmento))
    .join('/');
}

function formatearFechaAmz(fecha: Date): { amzDate: string; dateStamp: string } {
  const iso = fecha.toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate: iso, dateStamp: iso.slice(0, 8) };
}

export function firmarRequestS3(params: {
  config: ConfigS3;
  method: 'PUT' | 'GET' | 'DELETE';
  key: string;
  body?: Buffer;
  contentType?: string;
  ahora?: Date;
}): { url: string; headers: Record<string, string> } {
  const { config, method, key, body, contentType, ahora = new Date() } = params;
  const endpointLimpio = config.endpoint.replace(/\/+$/, '');
  const keyCodificada = codificarKeyS3(key);
  const bucketCodificado = codificarRfc3986(config.bucket);
  const canonicalUri = `/${bucketCodificado}/${keyCodificada}`;
  const url = `${endpointLimpio}${canonicalUri}`;
  const parsedUrl = new URL(url);

  const payloadHash = body ? sha256Hex(body) : sha256Hex('');
  const { amzDate, dateStamp } = formatearFechaAmz(ahora);
  const region = config.region || 'auto';
  const service = 's3';

  const canonicalHeaders =
    `host:${parsedUrl.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method,
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmac(`AWS4${config.secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${config.accessKey}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const headers: Record<string, string> = {
    Authorization: authorization,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) {
    headers['Content-Type'] = contentType;
  }
  return { url, headers };
}

export async function s3PutObject(
  config: ConfigS3,
  key: string,
  body: Buffer,
  contentType: string,
): Promise<void> {
  const { url, headers } = firmarRequestS3({
    config,
    method: 'PUT',
    key,
    body,
    contentType,
  });
  const res = await fetch(url, {
    method: 'PUT',
    headers: { ...headers, 'Content-Length': String(body.length) },
    body: new Uint8Array(body),
    signal: AbortSignal.timeout(TIMEOUT_S3_MS),
  });
  if (!res.ok) {
    const detalle = await res.text().catch(() => '');
    throw new Error(`Error al subir archivo a storage externo (${res.status}): ${detalle.slice(0, 200)}`);
  }
}

export async function s3GetObject(config: ConfigS3, key: string): Promise<Buffer> {
  const { url, headers } = firmarRequestS3({ config, method: 'GET', key });
  const res = await fetch(url, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(TIMEOUT_S3_MS),
  });
  if (!res.ok) {
    throw new Error(`Error al descargar archivo de storage externo (${res.status})`);
  }
  const arrayBuf = await res.arrayBuffer();
  return Buffer.from(arrayBuf);
}

export async function s3DeleteObject(config: ConfigS3, key: string): Promise<void> {
  const { url, headers } = firmarRequestS3({ config, method: 'DELETE', key });
  const res = await fetch(url, {
    method: 'DELETE',
    headers,
    signal: AbortSignal.timeout(TIMEOUT_S3_MS),
  });
  if (!res.ok && res.status !== 404) {
    throw new Error(`Error al eliminar archivo de storage externo (${res.status})`);
  }
}
