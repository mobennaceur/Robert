-- Version 0.4.0 : bilan carbone, protection des personnes, conduite, rentabilité et portefeuille de points.
-- Les kilomètres de fidélité deviennent des points, un pour un (ADR 0015). Aucun solde n'est perdu.

ALTER TABLE "driver" ADD COLUMN "standing" jsonb, ADD COLUMN "social_rate" double precision;
ALTER TABLE "vehicle" ADD COLUMN "fuel" text, ADD COLUMN "per100" double precision, ADD COLUMN "odometer" integer, ADD COLUMN "checked_at" timestamptz;
ALTER TABLE "ride"
  ADD COLUMN "empty_m" integer NOT NULL DEFAULT 0,
  ADD COLUMN "carbon" jsonb,
  ADD COLUMN "safety" jsonb;
ALTER TABLE "ride" ALTER COLUMN "empty_m" DROP DEFAULT;
-- L'ancien écart de CO2 venait d'une autre méthode : le bilan des courses passées est recalculé à la lecture.
ALTER TABLE "ride" DROP COLUMN "co2_g";

ALTER TABLE "voucher" RENAME COLUMN "client_id" TO "account_id";
ALTER TABLE "voucher" DROP CONSTRAINT IF EXISTS voucher_client_id_fkey;
ALTER TABLE "voucher" ADD CONSTRAINT voucher_account_id_fkey FOREIGN KEY ("account_id") REFERENCES "account" (id);
ALTER TABLE "voucher" ADD COLUMN "points" integer NOT NULL DEFAULT 0, ADD COLUMN "code" text;
ALTER TABLE "voucher" ALTER COLUMN "points" DROP DEFAULT;
DROP INDEX voucher_client_id_idx;

CREATE TABLE "point" (
  "id" text PRIMARY KEY,
  "account_id" text NOT NULL REFERENCES "account" (id),
  "side" text NOT NULL,
  "kind" text NOT NULL,
  "points" integer NOT NULL,
  "ride_id" text REFERENCES "ride" (id),
  "at" timestamptz NOT NULL,
  "expires_at" timestamptz NOT NULL
);

CREATE TABLE "trip" (
  "id" text PRIMARY KEY,
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "ride_id" text REFERENCES "ride" (id),
  "started_at" timestamptz NOT NULL,
  "ended_at" timestamptz NOT NULL,
  "exposure" jsonb NOT NULL,
  "score" integer,
  "source" text NOT NULL
);

CREATE TABLE "motion" (
  "id" text PRIMARY KEY,
  "trip_id" text NOT NULL REFERENCES "trip" (id),
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "kind" text NOT NULL,
  "at" timestamptz NOT NULL,
  "lat" double precision NOT NULL,
  "lon" double precision NOT NULL,
  "peak" double precision NOT NULL,
  "seconds" integer NOT NULL,
  "weight" integer NOT NULL,
  "speed" integer NOT NULL,
  "allowed" integer,
  "sure" boolean NOT NULL,
  "status" text NOT NULL,
  "reason" text,
  "answer" text,
  "reviewed_at" timestamptz
);

CREATE TABLE "expense" (
  "id" text PRIMARY KEY,
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "kind" text NOT NULL,
  "amount" integer NOT NULL,
  "on" text NOT NULL,
  "every" boolean NOT NULL,
  "quantity" double precision,
  "carrier" text,
  "odometer" integer,
  "note" text NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "upkeep" (
  "id" text PRIMARY KEY,
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "label" text NOT NULL,
  "every_km" integer,
  "every_months" integer,
  "last_km" integer,
  "last_on" text
);

CREATE TABLE "shift" (
  "id" text PRIMARY KEY,
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "started_at" timestamptz NOT NULL,
  "ended_at" timestamptz NOT NULL,
  "online_s" integer NOT NULL,
  "paid_m" integer NOT NULL,
  "empty_m" integer NOT NULL,
  "rides" integer NOT NULL,
  "longest_s" integer NOT NULL
);

CREATE TABLE "elsewhere" (
  "id" text PRIMARY KEY,
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "platform" text NOT NULL,
  "from" text NOT NULL,
  "to" text NOT NULL,
  "fares" integer NOT NULL,
  "fees" integer NOT NULL,
  "online_s" integer NOT NULL,
  "meters" integer NOT NULL,
  "rides" integer NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "share" (
  "id" text PRIMARY KEY,
  "ride_id" text NOT NULL REFERENCES "ride" (id),
  "account_id" text NOT NULL REFERENCES "account" (id),
  "name" text NOT NULL,
  "revoked" boolean NOT NULL,
  "seen_at" timestamptz,
  "created_at" timestamptz NOT NULL,
  "expires_at" timestamptz NOT NULL
);

CREATE TABLE "alarm" (
  "id" text PRIMARY KEY,
  "ride_id" text REFERENCES "ride" (id),
  "account_id" text NOT NULL REFERENCES "account" (id),
  "role" text NOT NULL,
  "level" text NOT NULL,
  "place" jsonb,
  "seen" jsonb NOT NULL,
  "opened_at" timestamptz NOT NULL,
  "closed_at" timestamptz,
  "closing" text
);

CREATE TABLE "incident" (
  "id" text PRIMARY KEY,
  "number" text NOT NULL,
  "ride_id" text REFERENCES "ride" (id),
  "account_id" text NOT NULL REFERENCES "account" (id),
  "role" text NOT NULL,
  "category" text NOT NULL,
  "severity" integer NOT NULL,
  "text" text NOT NULL,
  "status" text NOT NULL,
  "due_at" timestamptz NOT NULL,
  "context" jsonb NOT NULL,
  "outcome" text,
  "created_at" timestamptz NOT NULL,
  "updated_at" timestamptz NOT NULL
);

CREATE TABLE "incident_note" (
  "id" text PRIMARY KEY,
  "incident_id" text NOT NULL REFERENCES "incident" (id),
  "author" text NOT NULL,
  "kind" text NOT NULL,
  "text" text NOT NULL,
  "at" timestamptz NOT NULL
);

CREATE TABLE "proof" (
  "id" text PRIMARY KEY,
  "incident_id" text NOT NULL REFERENCES "incident" (id),
  "name" text NOT NULL,
  "content" text NOT NULL,
  "at" timestamptz NOT NULL
);

CREATE TABLE "apart" (
  "id" text PRIMARY KEY,
  "client_id" text NOT NULL REFERENCES "client" (id),
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "incident_id" text NOT NULL REFERENCES "incident" (id),
  "at" timestamptz NOT NULL
);

CREATE TABLE "benefit" (
  "id" text PRIMARY KEY,
  "category" text NOT NULL,
  "partner" text NOT NULL,
  "title" text NOT NULL,
  "terms" text NOT NULL,
  "green" text,
  "drive" text,
  "active" boolean NOT NULL,
  "fictional" boolean NOT NULL,
  "created_at" timestamptz NOT NULL
);

CREATE TABLE "interest" (
  "id" text PRIMARY KEY,
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "category" text NOT NULL,
  "detail" text NOT NULL,
  "at" timestamptz NOT NULL
);

CREATE INDEX point_account_id_at_idx ON "point" ("account_id", "at");
CREATE INDEX voucher_account_id_idx ON "voucher" ("account_id");
CREATE INDEX trip_driver_id_started_at_idx ON "trip" ("driver_id", "started_at");
CREATE INDEX trip_ride_id_idx ON "trip" ("ride_id");
CREATE INDEX motion_driver_id_at_idx ON "motion" ("driver_id", "at");
CREATE INDEX motion_status_idx ON "motion" ("status");
CREATE INDEX expense_driver_id_on_idx ON "expense" ("driver_id", "on");
CREATE INDEX upkeep_driver_id_idx ON "upkeep" ("driver_id");
CREATE INDEX shift_driver_id_started_at_idx ON "shift" ("driver_id", "started_at");
CREATE INDEX elsewhere_driver_id_to_idx ON "elsewhere" ("driver_id", "to");
CREATE INDEX share_ride_id_idx ON "share" ("ride_id");
CREATE INDEX share_account_id_idx ON "share" ("account_id");
CREATE INDEX alarm_account_id_opened_at_idx ON "alarm" ("account_id", "opened_at");
CREATE INDEX alarm_ride_id_idx ON "alarm" ("ride_id");
CREATE INDEX incident_account_id_idx ON "incident" ("account_id");
CREATE INDEX incident_status_idx ON "incident" ("status");
CREATE INDEX incident_note_incident_id_idx ON "incident_note" ("incident_id");
CREATE INDEX proof_incident_id_idx ON "proof" ("incident_id");
CREATE INDEX apart_client_id_idx ON "apart" ("client_id");
CREATE INDEX apart_driver_id_idx ON "apart" ("driver_id");
CREATE INDEX interest_category_idx ON "interest" ("category");

INSERT INTO "point" ("id", "account_id", "side", "kind", "points", "ride_id", "at", "expires_at")
  SELECT "id", "client_id", 'client', CASE "kind" WHEN 'ride' THEN 'distance' WHEN 'voucher' THEN 'reward' ELSE "kind" END, "km", "ride_id", "at", "expires_at" FROM "kilometer";
DROP TABLE "kilometer";
