-- Allow compressed email attachments in the admin document bucket without
-- changing any other MIME type restrictions.
-- Bucket configuration is managed by Supabase in the `storage` schema; this
-- migration does not read or write application tables in the `kdadks` schema.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'kdadks-admin-documents'
  ) THEN
    RAISE EXCEPTION 'Storage bucket kdadks-admin-documents does not exist.';
  END IF;

  UPDATE storage.buckets
  SET allowed_mime_types = CASE
    WHEN allowed_mime_types IS NULL
      OR 'application/gzip' = ANY(allowed_mime_types)
      THEN allowed_mime_types
    ELSE array_append(allowed_mime_types, 'application/gzip')
  END
  WHERE id = 'kdadks-admin-documents';
END;
$$;
