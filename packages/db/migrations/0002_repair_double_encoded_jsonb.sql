-- Rows written through Bun.sql before src/jsonb-column.ts stored each JSONB value
-- as a JSON string holding the JSON text. Unwrap them. Only identifiers.data was
-- written that way before Wave 2; it always holds an object, never a string.
UPDATE "identifiers" SET "data" = ("data" #>> '{}')::jsonb WHERE jsonb_typeof("data") = 'string';
