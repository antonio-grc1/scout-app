-- Token secreto revocable por usuario para suscripción de calendario iCal (Google Calendar, Apple Calendar, Outlook).
ALTER TABLE "usuarios"
  ADD COLUMN "calendario_feed_token" VARCHAR(80);

CREATE UNIQUE INDEX "usuarios_calendario_feed_token_key"
  ON "usuarios"("calendario_feed_token");
