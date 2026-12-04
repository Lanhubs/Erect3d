-- The vector reading of a converted drawing, keyed by the raster it describes. It lives in its own
-- table so the source_plans sweep never takes the exact geometry with it.
CREATE TABLE cad_vector_indexes (
  id text PRIMARY KEY,
  project_id text NOT NULL REFERENCES projects(id),
  raster_asset_id text NOT NULL UNIQUE REFERENCES assets(id),
  manifest_asset_id text REFERENCES assets(id),
  source_id text NOT NULL,
  page integer NOT NULL,
  units text NOT NULL,
  units_origin text NOT NULL,
  metres_per_unit double precision,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX cad_vector_indexes_source ON cad_vector_indexes(project_id,source_id);
