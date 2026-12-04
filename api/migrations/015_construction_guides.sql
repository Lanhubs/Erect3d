CREATE TABLE construction_guides (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  actor_id text NOT NULL REFERENCES users(id),
  building_id text NOT NULL,
  model_revision bigint NOT NULL DEFAULT 0,
  plan jsonb NOT NULL,
  estimate jsonb NOT NULL,
  narrative jsonb,
  job_id text REFERENCES jobs(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX construction_guides_project ON construction_guides(project_id, created_at DESC);
