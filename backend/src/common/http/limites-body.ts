import { json, urlencoded, type NextFunction, type Request, type RequestHandler, type Response } from 'express';

/** Límite general del cuerpo: alcanza de sobra para cualquier formulario de la app. */
export const LIMITE_BODY_GENERAL = '1mb';
/** Límite de las rutas que reciben archivos en base64 (PDF de hasta 2 MB ≈ 2,7 MB en base64). */
export const LIMITE_BODY_ARCHIVOS = '10mb';

/**
 * Rutas que reciben archivos en el cuerpo JSON: comprobantes, gastos de caja (ticket o factura), biblioteca, el recibo en PDF que se
 * manda por correo y las plantillas de legajo (pueden traer el PDF base). El resto queda en 1 MB:
 * con 10 MB en todas, cualquier usuario podía mandar cuerpos enormes a cualquier ruta.
 */
const RUTAS_CON_ARCHIVOS: readonly RegExp[] = [
  /^\/api\/tesoreria\/comprobantes\/?$/,
  /^\/api\/tesoreria\/gastos(\/\d+)?\/?$/,
  /^\/api\/biblioteca(\/\d+)?\/?$/,
  /^\/api\/tesoreria\/pagos\/\d+\/recibo\/enviar-correo\/?$/,
  /^\/api\/legajos\/plantillas(\/\d+)?\/?$/,
  /^\/api\/legajos\/educadores-docs(\/\d+)?\/?$/,
];

export function esRutaConArchivos(path: string): boolean {
  return RUTAS_CON_ARCHIVOS.some((r) => r.test(path));
}

/** Parsers JSON y urlencoded con el límite que corresponde a cada ruta. */
export function parsersConLimite(): RequestHandler[] {
  const jsonArchivos = json({ limit: LIMITE_BODY_ARCHIVOS });
  const jsonGeneral = json({ limit: LIMITE_BODY_GENERAL });
  return [
    (req: Request, res: Response, next: NextFunction) =>
      (esRutaConArchivos(req.path) ? jsonArchivos : jsonGeneral)(req, res, next),
    urlencoded({ extended: true, limit: LIMITE_BODY_GENERAL }),
  ];
}
