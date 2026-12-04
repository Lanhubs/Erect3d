CREATE TABLE plans (
  id text PRIMARY KEY,
  name text NOT NULL,
  currency text NOT NULL DEFAULT 'NGN',
  price_ngn integer NOT NULL DEFAULT 0,
  monthly_ai_credits integer NOT NULL DEFAULT 0,
  monthly_guide_credits integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO plans(id, name, currency, price_ngn, monthly_ai_credits, monthly_guide_credits, is_active) VALUES
  ('free', 'Free Starter', 'NGN', 0, 0, 0, true),
  ('personal', 'Personal', 'NGN', 5000, 15, 1, true),
  ('premium', 'Premium', 'NGN', 15000, 60, 4, true)
ON CONFLICT(id) DO UPDATE SET
  name = EXCLUDED.name,
  currency = EXCLUDED.currency,
  price_ngn = EXCLUDED.price_ngn,
  monthly_ai_credits = EXCLUDED.monthly_ai_credits,
  monthly_guide_credits = EXCLUDED.monthly_guide_credits,
  is_active = EXCLUDED.is_active;

CREATE TABLE introductory_entitlements (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  granted_operations integer NOT NULL DEFAULT 1,
  used_operations integer NOT NULL DEFAULT 0 CHECK(used_operations >= 0 AND used_operations <= granted_operations),
  used_action text CHECK(used_action IN ('interpret', 'create')),
  job_id text REFERENCES jobs(id),
  reserved_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE subscriptions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id text NOT NULL REFERENCES plans(id),
  provider text NOT NULL DEFAULT 'bachs',
  provider_subscription_id text UNIQUE,
  provider_customer_id text,
  status text NOT NULL CHECK(status IN ('pending', 'active', 'past_due', 'cancelled', 'expired')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX subscriptions_user ON subscriptions(user_id, created_at DESC);

CREATE TABLE payments (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subscription_id text REFERENCES subscriptions(id),
  plan_id text NOT NULL REFERENCES plans(id),
  provider text NOT NULL DEFAULT 'bachs',
  checkout_id text UNIQUE,
  provider_payment_id text UNIQUE,
  reference text NOT NULL UNIQUE,
  currency text NOT NULL DEFAULT 'NGN',
  amount_ngn integer NOT NULL,
  status text NOT NULL CHECK(status IN ('pending', 'succeeded', 'failed', 'cancelled', 'refunded')),
  checkout_url text,
  metadata jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX payments_user ON payments(user_id, created_at DESC);

CREATE TABLE payment_webhook_events (
  id text PRIMARY KEY,
  provider text NOT NULL DEFAULT 'bachs',
  event_type text NOT NULL,
  payload jsonb NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE credit_accounts (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  ai_credits_available integer NOT NULL DEFAULT 0 CHECK(ai_credits_available >= 0),
  ai_credits_reserved integer NOT NULL DEFAULT 0 CHECK(ai_credits_reserved >= 0),
  guide_credits_available integer NOT NULL DEFAULT 0 CHECK(guide_credits_available >= 0),
  guide_credits_reserved integer NOT NULL DEFAULT 0 CHECK(guide_credits_reserved >= 0),
  period_start timestamptz,
  period_end timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE credit_transactions (
  id text PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subscription_id text REFERENCES subscriptions(id),
  kind text NOT NULL CHECK(kind IN ('grant', 'reserve', 'finalize', 'release', 'reset')),
  bucket text NOT NULL CHECK(bucket IN ('introductory', 'ai', 'guide')),
  amount integer NOT NULL,
  reference_type text NOT NULL,
  reference_id text NOT NULL,
  status text NOT NULL DEFAULT 'committed',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(reference_type, reference_id, kind, bucket)
);
CREATE INDEX credit_transactions_user ON credit_transactions(user_id, created_at DESC);
