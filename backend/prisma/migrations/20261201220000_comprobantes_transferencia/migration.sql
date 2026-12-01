-- Almacenamiento liviano de archivos adjuntos (PostgreSQL Bytes) y comprobantes de transferencia de familias.
CREATE TYPE "EstadoComprobanteTransferencia" AS ENUM (
  'PENDIENTE',
  'APROBADO',
  'RECHAZADO'
);

CREATE TABLE "archivos_adjuntos" (
    "id" SERIAL NOT NULL,
    "nombre_original" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "tamano_bytes" INTEGER NOT NULL,
    "contenido" BYTEA NOT NULL,
    "subido_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "archivos_adjuntos_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "comprobantes_transferencia" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "enviado_por_usuario_id" INTEGER NOT NULL,
    "monto_informado" DECIMAL(12, 2) NOT NULL,
    "fecha_transferencia" DATE NOT NULL,
    "referencia" VARCHAR(100),
    "observaciones" VARCHAR(500),
    "cargos_sugeridos_json" JSONB NOT NULL DEFAULT '[]',
    "archivo_id" INTEGER NOT NULL,
    "estado" "EstadoComprobanteTransferencia" NOT NULL DEFAULT 'PENDIENTE',
    "motivo_rechazo" VARCHAR(300),
    "revisado_por_id" INTEGER,
    "revisado_at" TIMESTAMP(3),
    "pago_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "comprobantes_transferencia_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "archivos_adjuntos_subido_por_id_idx" ON "archivos_adjuntos"("subido_por_id");
CREATE UNIQUE INDEX "comprobantes_transferencia_pago_id_key" ON "comprobantes_transferencia"("pago_id");
CREATE INDEX "comprobantes_transferencia_estado_created_at_idx" ON "comprobantes_transferencia"("estado", "created_at" DESC);
CREATE INDEX "comprobantes_transferencia_usuario_id_estado_idx" ON "comprobantes_transferencia"("usuario_id", "estado");

ALTER TABLE "archivos_adjuntos" ADD CONSTRAINT "archivos_adjuntos_subido_por_id_fkey" FOREIGN KEY ("subido_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "comprobantes_transferencia" ADD CONSTRAINT "comprobantes_transferencia_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "comprobantes_transferencia" ADD CONSTRAINT "comprobantes_transferencia_enviado_por_usuario_id_fkey" FOREIGN KEY ("enviado_por_usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "comprobantes_transferencia" ADD CONSTRAINT "comprobantes_transferencia_revisado_por_id_fkey" FOREIGN KEY ("revisado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "comprobantes_transferencia" ADD CONSTRAINT "comprobantes_transferencia_archivo_id_fkey" FOREIGN KEY ("archivo_id") REFERENCES "archivos_adjuntos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "comprobantes_transferencia" ADD CONSTRAINT "comprobantes_transferencia_pago_id_fkey" FOREIGN KEY ("pago_id") REFERENCES "pagos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "archivos_adjuntos" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "comprobantes_transferencia" ENABLE ROW LEVEL SECURITY;
