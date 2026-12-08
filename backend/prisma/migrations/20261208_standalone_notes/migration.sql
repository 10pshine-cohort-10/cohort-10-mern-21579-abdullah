ALTER TABLE "notes" DROP CONSTRAINT "notes_user_id_fkey";

DROP INDEX "notes_user_id_updated_at_idx";

ALTER TABLE "notes" DROP COLUMN "user_id";

DROP TABLE "users";

CREATE INDEX "notes_updated_at_idx" ON "notes"("updated_at" DESC);
