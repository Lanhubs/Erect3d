-- Stored files are referenced by a canonical, unsigned URL. The object key stays recoverable from
-- it because the key is the signing input; a signed URL is a bearer credential and is never stored.
-- The backfill is expressed in SQL so the migration needs no access to the storage configuration.
ALTER TABLE assets ADD COLUMN object_url text;
UPDATE assets SET object_url = 'local://' || object_key WHERE object_url IS NULL;
ALTER TABLE assets ALTER COLUMN object_url SET NOT NULL;
CREATE UNIQUE INDEX assets_object_url ON assets(object_url);
ALTER TABLE assets DROP COLUMN object_key;
