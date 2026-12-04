INSERT INTO plans(id, name, currency, price_ngn, monthly_ai_credits, monthly_guide_credits, is_active) VALUES
  ('plus', 'Plus', 'NGN', 9500, 35, 2, true)
ON CONFLICT(id) DO UPDATE SET
  name = EXCLUDED.name,
  currency = EXCLUDED.currency,
  price_ngn = EXCLUDED.price_ngn,
  monthly_ai_credits = EXCLUDED.monthly_ai_credits,
  monthly_guide_credits = EXCLUDED.monthly_guide_credits,
  is_active = EXCLUDED.is_active;

UPDATE plans SET name = 'Professional' WHERE id = 'premium';
