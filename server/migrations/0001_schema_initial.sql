-- Schéma initial. Montants en centimes, dates en UTC.
-- Les colonnes suivent core/store/schema.ts ; test/server/schema.test.ts vérifie qu'elles restent identiques.

-- Personnes : clients, chauffeurs et équipe.
CREATE TABLE "account" (
  "id" text PRIMARY KEY,
  "email" text,
  "phone" text,
  "first_name" text NOT NULL,
  "last_name" text NOT NULL,
  "password_hash" text,
  "roles" jsonb NOT NULL,
  "status" text NOT NULL,
  "fictional" boolean NOT NULL,
  "created_at" timestamptz NOT NULL
);

-- Sessions ouvertes. id contient l’empreinte du jeton, jamais le jeton.
CREATE TABLE "session" (
  "id" text PRIMARY KEY,
  "account_id" text NOT NULL REFERENCES "account" (id),
  "device" text NOT NULL,
  "created_at" timestamptz NOT NULL,
  "expires_at" timestamptz NOT NULL
);

-- Profil professionnel du chauffeur.
CREATE TABLE "driver" (
  "id" text PRIMARY KEY REFERENCES "account" (id),
  "slug" text NOT NULL,
  "display_name" text NOT NULL,
  "legal_name" text NOT NULL,
  "legal_form" text NOT NULL,
  "siren" text NOT NULL,
  "vat_regime" text NOT NULL,
  "vtc_card" text NOT NULL,
  "registry_number" text NOT NULL,
  "address" text NOT NULL,
  "base" jsonb,
  "status" text NOT NULL CHECK ("status" IN ('draft', 'submitted', 'verified', 'suspended', 'closed')),
  "status_reason" text,
  "bio" text NOT NULL,
  "pay_link" text,
  "accepts_network" boolean NOT NULL,
  "paused" boolean NOT NULL,
  "tariff" jsonb NOT NULL,
  "weekly" jsonb NOT NULL,
  "exceptions" jsonb NOT NULL,
  "relay_ids" jsonb NOT NULL,
  "position" jsonb,
  "usual_hourly" integer,
  "commitment" text,
  "remote" boolean NOT NULL,
  "last_served_at" timestamptz,
  "created_at" timestamptz NOT NULL
);

-- Profil client et origine de la relation commerciale.
CREATE TABLE "client" (
  "id" text PRIMARY KEY REFERENCES "account" (id),
  "kind" text NOT NULL CHECK ("kind" IN ('person', 'company', 'guest')),
  "company" text,
  "siren" text,
  "company_status" text,
  "preferences" jsonb NOT NULL,
  "consents" jsonb NOT NULL,
  "origin_kind" text,
  "origin_driver_id" text REFERENCES "driver" (id),
  "origin_since" timestamptz,
  "invited_by" text,
  "favorite_driver_id" text,
  "relay_approved" boolean NOT NULL
);

-- Adresses enregistrées.
CREATE TABLE "place" (
  "id" text PRIMARY KEY,
  "client_id" text NOT NULL REFERENCES "client" (id),
  "label" text NOT NULL,
  "address" text NOT NULL,
  "lat" double precision NOT NULL,
  "lon" double precision NOT NULL
);

-- Véhicule.
CREATE TABLE "vehicle" (
  "id" text PRIMARY KEY,
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "make" text NOT NULL,
  "model" text NOT NULL,
  "color" text NOT NULL,
  "plate" text NOT NULL,
  "energy" text NOT NULL,
  "seats" integer NOT NULL,
  "bags" integer NOT NULL
);

-- Pièces du dossier. content garde l’image, à déplacer vers un stockage objet au-delà du pilote.
CREATE TABLE "document" (
  "id" text PRIMARY KEY,
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "kind" text NOT NULL,
  "number" text,
  "expires_on" text,
  "file_name" text,
  "status" text NOT NULL,
  "reason" text,
  "updated_at" timestamptz NOT NULL
);

-- Photo ou PDF d'une pièce. À part : la vérification d'un chauffeur ne lit pas les images.
CREATE TABLE "scan" (
  "id" text PRIMARY KEY REFERENCES "document" (id) ON DELETE CASCADE,
  "content" text NOT NULL
);

-- Prix annoncés, valables 20 minutes.
CREATE TABLE "quote" (
  "id" text PRIMARY KEY,
  "from" jsonb NOT NULL,
  "to" jsonb NOT NULL,
  "pickup_at" timestamptz NOT NULL,
  "distance_m" integer NOT NULL,
  "duration_s" integer NOT NULL,
  "line" jsonb NOT NULL,
  "estimated" boolean NOT NULL,
  "driver_id" text,
  "price" integer NOT NULL,
  "detail" jsonb NOT NULL,
  "expires_at" timestamptz NOT NULL
);

-- Courses.
CREATE TABLE "ride" (
  "id" text PRIMARY KEY,
  "number" text NOT NULL,
  "token" text NOT NULL,
  "client_id" text NOT NULL REFERENCES "client" (id),
  "passenger" jsonb NOT NULL,
  "from" jsonb NOT NULL,
  "to" jsonb NOT NULL,
  "pickup_at" timestamptz NOT NULL,
  "distance_m" integer NOT NULL,
  "duration_s" integer NOT NULL,
  "line" jsonb NOT NULL,
  "estimated" boolean NOT NULL,
  "options" jsonb NOT NULL,
  "price" integer NOT NULL CHECK ("price" >= 0),
  "detail" jsonb NOT NULL,
  "tariff" jsonb NOT NULL,
  "company" boolean NOT NULL,
  "origin_kind" text NOT NULL,
  "origin_driver_id" text,
  "chosen_driver_id" text,
  "relay_allowed" boolean NOT NULL,
  "relay_asked" boolean NOT NULL,
  "driver_id" text REFERENCES "driver" (id),
  "driver_card" jsonb,
  "status" text NOT NULL CHECK ("status" IN ('requested', 'confirmed', 'approaching', 'arrived', 'onboard', 'completed', 'cancelled', 'noshow', 'unassigned', 'taxi')),
  "times" jsonb NOT NULL,
  "reason" text,
  "cancel_fee" integer NOT NULL,
  "pay_method" text NOT NULL,
  "paid" boolean NOT NULL,
  "waited_min" integer NOT NULL,
  "waiting_fee" integer NOT NULL,
  "fund_credit" integer NOT NULL,
  "split" jsonb,
  "energy" text,
  "co2_g" integer NOT NULL,
  "remote" boolean NOT NULL,
  "created_at" timestamptz NOT NULL
);

-- Présentation d’une course à un chauffeur, avec la règle appliquée.
CREATE TABLE "proposal" (
  "id" text PRIMARY KEY,
  "ride_id" text NOT NULL REFERENCES "ride" (id),
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "rank" integer NOT NULL,
  "reason" text NOT NULL,
  "approach_km" double precision NOT NULL,
  "sent_at" timestamptz NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "answer" text NOT NULL CHECK ("answer" IN ('pending', 'accepted', 'declined', 'expired', 'withdrawn', 'released')),
  "answered_at" timestamptz
);

-- Écritures par chauffeur, en centimes.
CREATE TABLE "ledger" (
  "id" text PRIMARY KEY,
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "ride_id" text REFERENCES "ride" (id),
  "kind" text NOT NULL,
  "amount" integer NOT NULL,
  "month" text NOT NULL,
  "at" timestamptz NOT NULL
);

-- Factures, numérotées sans rupture par chauffeur et par année.
CREATE TABLE "invoice" (
  "id" text PRIMARY KEY,
  "driver_id" text NOT NULL REFERENCES "driver" (id),
  "ride_id" text NOT NULL REFERENCES "ride" (id),
  "number" text NOT NULL,
  "year" integer NOT NULL,
  "seq" integer NOT NULL,
  "seller" jsonb NOT NULL,
  "buyer" jsonb NOT NULL,
  "lines" jsonb NOT NULL,
  "totals" jsonb NOT NULL,
  "issued_at" timestamptz NOT NULL
);

-- Compteur de fidélité : gains et dépenses.
CREATE TABLE "kilometer" (
  "id" text PRIMARY KEY,
  "client_id" text NOT NULL REFERENCES "client" (id),
  "ride_id" text,
  "kind" text NOT NULL,
  "km" integer NOT NULL,
  "at" timestamptz NOT NULL,
  "expires_at" timestamptz NOT NULL
);

-- Bons de fidélité.
CREATE TABLE "voucher" (
  "id" text PRIMARY KEY,
  "client_id" text NOT NULL REFERENCES "client" (id),
  "kind" text NOT NULL,
  "cap" integer NOT NULL CHECK ("cap" >= 0),
  "status" text NOT NULL,
  "ride_id" text,
  "cost" integer NOT NULL,
  "created_at" timestamptz NOT NULL,
  "expires_at" timestamptz NOT NULL
);

-- Cagnotte commune.
CREATE TABLE "fund" (
  "id" text PRIMARY KEY,
  "ride_id" text,
  "voucher_id" text,
  "amount" integer NOT NULL,
  "at" timestamptz NOT NULL
);

-- Commerces partenaires.
CREATE TABLE "partner" (
  "id" text PRIMARY KEY,
  "name" text NOT NULL,
  "category" text NOT NULL,
  "address" text NOT NULL,
  "lat" double precision NOT NULL,
  "lon" double precision NOT NULL,
  "kind" text NOT NULL,
  "text" text NOT NULL,
  "contribution" integer NOT NULL,
  "minimum" integer NOT NULL,
  "pin" text NOT NULL,
  "active" boolean NOT NULL,
  "fictional" boolean NOT NULL,
  "created_at" timestamptz NOT NULL
);

-- Codes remis aux clients.
CREATE TABLE "offer" (
  "id" text PRIMARY KEY,
  "partner_id" text NOT NULL REFERENCES "partner" (id),
  "ride_id" text NOT NULL REFERENCES "ride" (id),
  "client_id" text NOT NULL,
  "code" text NOT NULL,
  "status" text NOT NULL,
  "contribution" integer NOT NULL,
  "created_at" timestamptz NOT NULL,
  "used_at" timestamptz
);

-- Notifications.
CREATE TABLE "notice" (
  "id" text PRIMARY KEY,
  "account_id" text NOT NULL REFERENCES "account" (id),
  "kind" text NOT NULL,
  "ride_id" text,
  "data" jsonb NOT NULL,
  "read" boolean NOT NULL,
  "at" timestamptz NOT NULL
);

-- Appareils inscrits aux notifications.
CREATE TABLE "push" (
  "id" text PRIMARY KEY,
  "account_id" text NOT NULL REFERENCES "account" (id),
  "endpoint" text NOT NULL,
  "keys" jsonb NOT NULL,
  "created_at" timestamptz NOT NULL
);

-- Signalements.
CREATE TABLE "ticket" (
  "id" text PRIMARY KEY,
  "ride_id" text,
  "account_id" text NOT NULL REFERENCES "account" (id),
  "subject" text NOT NULL,
  "message" text NOT NULL,
  "status" text NOT NULL,
  "answer" text,
  "at" timestamptz NOT NULL
);

-- Journal des actions sensibles.
CREATE TABLE "audit" (
  "id" text PRIMARY KEY,
  "actor_id" text,
  "action" text NOT NULL,
  "target" text,
  "data" jsonb NOT NULL,
  "at" timestamptz NOT NULL
);

-- Réglages.
CREATE TABLE "setting" (
  "id" text PRIMARY KEY,
  "value" jsonb NOT NULL
);

-- Index : ils couvrent toutes les recherches du code.
CREATE UNIQUE INDEX account_email_idx ON "account" ("email");
CREATE INDEX account_phone_idx ON "account" ("phone");
CREATE INDEX session_account_id_idx ON "session" ("account_id");
CREATE INDEX client_origin_driver_id_idx ON "client" ("origin_driver_id");
CREATE INDEX place_client_id_idx ON "place" ("client_id");
CREATE UNIQUE INDEX driver_slug_idx ON "driver" ("slug");
CREATE INDEX driver_status_idx ON "driver" ("status");
CREATE INDEX vehicle_driver_id_idx ON "vehicle" ("driver_id");
CREATE UNIQUE INDEX document_driver_id_kind_idx ON "document" ("driver_id", "kind");
CREATE UNIQUE INDEX ride_token_idx ON "ride" ("token");
CREATE INDEX ride_client_id_pickup_at_idx ON "ride" ("client_id", "pickup_at");
CREATE INDEX ride_driver_id_pickup_at_idx ON "ride" ("driver_id", "pickup_at");
CREATE INDEX ride_status_idx ON "ride" ("status");
CREATE INDEX proposal_driver_id_answer_idx ON "proposal" ("driver_id", "answer");
CREATE INDEX proposal_ride_id_idx ON "proposal" ("ride_id");
CREATE INDEX ledger_driver_id_month_idx ON "ledger" ("driver_id", "month");
CREATE UNIQUE INDEX invoice_driver_id_year_seq_idx ON "invoice" ("driver_id", "year", "seq");
CREATE UNIQUE INDEX invoice_ride_id_idx ON "invoice" ("ride_id");
CREATE INDEX kilometer_client_id_idx ON "kilometer" ("client_id");
CREATE INDEX voucher_client_id_idx ON "voucher" ("client_id");
CREATE INDEX offer_ride_id_idx ON "offer" ("ride_id");
CREATE UNIQUE INDEX offer_partner_id_code_idx ON "offer" ("partner_id", "code");
CREATE INDEX notice_account_id_at_idx ON "notice" ("account_id", "at");
CREATE INDEX push_account_id_idx ON "push" ("account_id");
CREATE UNIQUE INDEX push_endpoint_idx ON "push" ("endpoint");
CREATE INDEX ticket_status_idx ON "ticket" ("status");
CREATE INDEX audit_at_idx ON "audit" ("at");
CREATE INDEX proposal_pending_idx ON "proposal" ("expires_at") WHERE "answer" = 'pending';
