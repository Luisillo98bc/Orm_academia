BEGIN;
ALTER TABLE "payments"
  ADD COLUMN "charge_reconcile_after" TIMESTAMP(3),
  ADD COLUMN "charge_reconcile_cursor" VARCHAR(40),
  ADD COLUMN "culqi_review_required_at" TIMESTAMP(3),
  ADD COLUMN "culqi_review_resolved_at" TIMESTAMP(3),
  ADD COLUMN "culqi_review_resolution" VARCHAR(500);

UPDATE "payments"
SET "charge_reconcile_after" = "charge_started_at" + INTERVAL '15 minutes'
WHERE "status" = 'PENDING' AND "charge_attempt_key" IS NOT NULL;

UPDATE "payments"
SET "culqi_review_required_at" = COALESCE("rejected_at", "updated_at")
WHERE "status" = 'REJECTED'
  AND ("culqi_charge_id" IS NOT NULL OR "culqi_order_id" IS NOT NULL)
  AND "rejection_reason" IN (
    'Cargo conciliado después de vencer la reserva; requiere devolución o regularización manual',
    'La orden de Culqi fue pagada después de expirar la reserva de 48 horas',
    'Cargo recibido después de expirar la reserva de 48 horas'
  );

CREATE INDEX "payments_status_charge_reconcile_after_charge_started_at_idx"
  ON "payments" ("status", "charge_reconcile_after", "charge_started_at");
COMMIT;
