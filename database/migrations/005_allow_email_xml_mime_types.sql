-- Ensure the admin document bucket accepts the MIME types used for GZIP and
-- XML email attachments, without changing its other restrictions.
-- Bucket configuration is managed by Supabase in the `storage` schema.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM storage.buckets
    WHERE id = 'kdadks-admin-documents'
  ) THEN
    RAISE EXCEPTION 'Storage bucket kdadks-admin-documents does not exist.';
  END IF;

  UPDATE storage.buckets AS bucket
  SET allowed_mime_types = bucket.allowed_mime_types || ARRAY(
    SELECT mime_type
    FROM unnest(ARRAY[
      'application/gzip',
      'application/x-gzip',
      'application/xml',
      'text/xml'
    ]::text[]) AS types(mime_type)
    WHERE NOT (mime_type = ANY(bucket.allowed_mime_types))
  )
  WHERE bucket.id = 'kdadks-admin-documents'
    AND bucket.allowed_mime_types IS NOT NULL;
END;
$$;
