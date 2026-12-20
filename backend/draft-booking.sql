-- Draft PostgreSQL schema. Not deployed. Server-only writes.
CREATE TABLE iconia_business (
 id uuid PRIMARY KEY
);
CREATE TABLE iconia_slot (
 business_id uuid NOT NULL REFERENCES iconia_business(id),
 id uuid NOT NULL,
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 PRIMARY KEY (business_id,id),
 CHECK (ends_at > starts_at)
);
CREATE TABLE iconia_booking (
 id uuid PRIMARY KEY,
 business_id uuid NOT NULL,
 slot_id uuid NOT NULL,
 status text NOT NULL CHECK (status IN ('confirmed','cancelled')),
 FOREIGN KEY (business_id,slot_id) REFERENCES iconia_slot(business_id,id)
);
CREATE UNIQUE INDEX iconia_one_active_booking ON iconia_booking(business_id,slot_id) WHERE status='confirmed';
ALTER TABLE iconia_business ENABLE ROW LEVEL SECURITY;
ALTER TABLE iconia_slot ENABLE ROW LEVEL SECURITY;
ALTER TABLE iconia_booking ENABLE ROW LEVEL SECURITY;
-- No client policies: deny by default. Server must authenticate membership,
-- validate slot and time, and map unique violation to HTTP 409 SLOT_TAKEN.
-- No personal data, no payments, no real bookings enabled by this migration.
