CREATE TABLE IF NOT EXISTS cost_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  route TEXT NOT NULL,
  roles TEXT[] NOT NULL,
  department TEXT,
  input_tokens INT NOT NULL DEFAULT 0,
  output_tokens INT NOT NULL DEFAULT 0,
  guardrail_units INT NOT NULL DEFAULT 0,
  latency_ms INT NOT NULL DEFAULT 0,
  estimated_usd NUMERIC(12, 6) NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS cost_events_created_at_idx ON cost_events (created_at DESC);

GRANT SELECT, INSERT ON cost_events TO aegis_app;
GRANT SELECT ON cost_events TO aegis_eval;

ALTER TABLE cost_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cost_events_app_insert ON cost_events;
CREATE POLICY cost_events_app_insert ON cost_events
  FOR INSERT TO aegis_app
  WITH CHECK (true);

DROP POLICY IF EXISTS cost_events_app_select ON cost_events;
CREATE POLICY cost_events_app_select ON cost_events
  FOR SELECT TO aegis_app
  USING (true);

DROP POLICY IF EXISTS cost_events_eval_select ON cost_events;
CREATE POLICY cost_events_eval_select ON cost_events
  FOR SELECT TO aegis_eval
  USING (true);
