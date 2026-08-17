/*
# Add Payment Type Column

## 1. Modified Tables

### `payments`
- Added `payment_type` (text) — "monthly" or "one_time", defaults to "monthly".
  This distinguishes recurring monthly tuition payments from one-time payments
  (e.g. registration fees, materials, exam fees).

## 2. Security
- No new tables; existing RLS policies cover the new column.

## 3. Important Notes
- Existing payment records default to "monthly" so nothing breaks.
- The column is nullable-safe with a CHECK constraint and a default.
*/

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS payment_type text NOT NULL DEFAULT 'monthly'
  CHECK (payment_type IN ('monthly', 'one_time'));

CREATE INDEX IF NOT EXISTS idx_payments_type ON payments(payment_type);
