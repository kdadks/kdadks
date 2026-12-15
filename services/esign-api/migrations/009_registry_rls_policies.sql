ALTER TABLE esign.tenant_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE esign.tenant_registry FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_registry_select ON esign.tenant_registry;
DROP POLICY IF EXISTS tenant_registry_insert ON esign.tenant_registry;
CREATE POLICY tenant_registry_select ON esign.tenant_registry
  FOR SELECT TO esign_app
  USING (true);
CREATE POLICY tenant_registry_insert ON esign.tenant_registry
  FOR INSERT TO esign_app
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE esign.provider_reference_map ENABLE ROW LEVEL SECURITY;
ALTER TABLE esign.provider_reference_map FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON esign.provider_reference_map;
CREATE POLICY tenant_isolation ON esign.provider_reference_map
  FOR ALL TO esign_app
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
