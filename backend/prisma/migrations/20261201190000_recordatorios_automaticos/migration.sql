-- Recordatorios automáticos (cuotas por vencer y legajos pendientes), configurables desde la app.
CREATE TABLE "configuracion_recordatorios" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "cuotas_activo" BOOLEAN NOT NULL DEFAULT false,
    "cuotas_dias_antes" INTEGER NOT NULL DEFAULT 3,
    "legajos_activo" BOOLEAN NOT NULL DEFAULT false,
    "legajos_cada_dias" INTEGER NOT NULL DEFAULT 7,
    "enviar_push" BOOLEAN NOT NULL DEFAULT true,
    "enviar_email" BOOLEAN NOT NULL DEFAULT false,
    "remitente_usuario_id" INTEGER,
    "ultima_ejecucion" TIMESTAMP(3),
    "ultimo_resultado_json" JSONB NOT NULL DEFAULT '{}',
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "configuracion_recordatorios_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "recordatorios_enviados" (
    "id" SERIAL NOT NULL,
    "tipo" VARCHAR(30) NOT NULL,
    "clave" VARCHAR(60) NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "enviado_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "recordatorios_enviados_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "recordatorios_enviados_tipo_clave_usuario_id_key" ON "recordatorios_enviados"("tipo", "clave", "usuario_id");
CREATE INDEX "recordatorios_enviados_usuario_id_idx" ON "recordatorios_enviados"("usuario_id");

ALTER TABLE "configuracion_recordatorios" ADD CONSTRAINT "configuracion_recordatorios_remitente_usuario_id_fkey" FOREIGN KEY ("remitente_usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "recordatorios_enviados" ADD CONSTRAINT "recordatorios_enviados_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Habilitar Row Level Security
ALTER TABLE "configuracion_recordatorios" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "recordatorios_enviados" ENABLE ROW LEVEL SECURITY;
