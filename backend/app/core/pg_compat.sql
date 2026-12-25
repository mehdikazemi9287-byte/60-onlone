-- PostgreSQL-only helpers, applied by app/core/migrator.py after migrations (idempotent, additive, no data change).
-- 1) The few SQLite JSON functions the application uses, so one query text runs on both databases.
--    Text that is not JSON gives NULL: PostgreSQL may evaluate a function before the filter that would skip the row.
CREATE OR REPLACE FUNCTION json_valid(doc text) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT doc IS JSON $$;
CREATE OR REPLACE FUNCTION json(doc text) RETURNS json LANGUAGE sql IMMUTABLE AS $$ SELECT doc::json $$;
CREATE OR REPLACE FUNCTION sq_json_type(v jsonb) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE jsonb_typeof(v) WHEN 'string' THEN 'text' WHEN 'boolean' THEN v::text
         WHEN 'number' THEN CASE WHEN v::text ~ '[.eE]' THEN 'real' ELSE 'integer' END ELSE jsonb_typeof(v) END $$;
CREATE OR REPLACE FUNCTION json_extract(doc text, path text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN doc IS JSON THEN jsonb_path_query_first(doc::jsonb, path::jsonpath, '{}', true) #>> '{}' END $$;
CREATE OR REPLACE FUNCTION json_type(doc text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT CASE WHEN doc IS JSON THEN sq_json_type(doc::jsonb) END $$;
CREATE OR REPLACE FUNCTION json_type(doc text, path text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN doc IS JSON THEN sq_json_type(jsonb_path_query_first(doc::jsonb, path::jsonpath, '{}', true)) END $$;
CREATE OR REPLACE FUNCTION json_each(doc text) RETURNS TABLE(key text, value text, type text) LANGUAGE sql IMMUTABLE AS $$
  SELECT (n - 1)::text, e #>> '{}', sq_json_type(e)
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(doc::jsonb) = 'array' THEN doc::jsonb ELSE '[]' END) WITH ORDINALITY a(e, n)
  UNION ALL
  SELECT k, e #>> '{}', sq_json_type(e)
    FROM jsonb_each(CASE WHEN jsonb_typeof(doc::jsonb) = 'object' THEN doc::jsonb ELSE '{}' END) o(k, e) $$;

CREATE OR REPLACE FUNCTION instr(hay text, needle text) RETURNS integer LANGUAGE sql IMMUTABLE AS $$ SELECT strpos(hay, needle) $$;

-- SQLite's datetime(base, modifier) and strftime(format, base, modifier), e.g. ('now', '-5 minutes'): UTC text, SQLite shape.
CREATE OR REPLACE FUNCTION sq_moment(base text, shift text) RETURNS timestamp LANGUAGE sql STABLE AS $$
  SELECT (CASE WHEN base = 'now' THEN timezone('UTC', now()) ELSE base::timestamp END) + shift::interval $$;
CREATE OR REPLACE FUNCTION datetime(base text, shift text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT to_char(sq_moment(base, shift), 'YYYY-MM-DD HH24:MI:SS') $$;
CREATE OR REPLACE FUNCTION strftime(fmt text, base text, shift text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT to_char(sq_moment(base, shift), replace(replace(replace(replace(replace(replace(replace(replace(replace(fmt,
    'T', '"T"'), 'Z', '"Z"'), '%Y', 'YYYY'), '%m', 'MM'), '%d', 'DD'), '%H', 'HH24'), '%M', 'MI'), '%S', 'SS'), '%f', 'SS.MS')) $$;

-- 2) Default timestamps in exactly the text SQLite writes: these columns are compared as text, and rows copied from
--    SQLite keep the SQLite shape ("2026-12-23 14:05:09" or "2026-12-23T14:05:09.123Z").
ALTER TABLE accounting_connector_accounts ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE accounting_connector_accounts ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE accounting_documents ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE accounting_documents ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE addresses ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE audit_logs ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE carrier_adapter_accounts ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE carrier_adapter_accounts ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE carrier_configs ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE cart_items ALTER COLUMN added_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE carts ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE carts ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE connector_accounts ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE connector_accounts ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE connector_audit_log ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE connector_health_log ALTER COLUMN checked_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE connector_mapping_templates ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE connector_mapping_templates ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE connector_wizard_sessions ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE connector_wizard_sessions ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE credit_allocations ALTER COLUMN valid_from SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE credit_allocations ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE credit_allocations ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE credit_contract_events ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE credit_contract_payments ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE credit_contracts ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE credit_contracts ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE credit_ledger_entries ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE credit_reservations ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE credit_statements ALTER COLUMN issued_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE credit_statements ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE debt_sales ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE erp_product_mappings ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE erp_product_mappings ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE event_consumers ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE exceptions ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE exceptions ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE external_product_mappings ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE external_product_mappings ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE field_provenance ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE freshness_policies ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE fulfillment_order_items ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE fulfillment_orders ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE fulfillment_orders ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE fulfillment_policies ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE fulfillment_state_log ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE group_accounts ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE group_accounts ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE gtin_lookup_cache ALTER COLUMN fetched_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE idempotency_keys ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE identifier_conflicts ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE identity_resolution_queue ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE identity_resolution_queue ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE import_column_templates ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE import_column_templates ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE import_job_rows ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE import_jobs ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE import_jobs ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE installment_agreements ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE installment_agreements ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE installment_payments ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE installment_plans ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE installment_schedules ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE integration_events ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE integration_events ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE inventory ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE inventory_source_stock ALTER COLUMN synced_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE inventory_source_stock ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE inventory_source_stock ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE inventory_sources ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE inventory_sources ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE knowledge_sources ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE knowledge_sources ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE ledger_entries ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE ledger_transactions ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE loyalty_ledger_entries ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE loyalty_tiers ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE master_products ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE master_products ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE orders ALTER COLUMN placed_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE organization_memberships ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE organization_memberships ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE organizations ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE organizations ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE partner_api_clients ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE partner_api_clients ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE partner_api_keys ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE partner_inbound_messages ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE partner_webhook_events ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE payment_intents ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE payment_intents ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE payments ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE price_source_entries ALTER COLUMN synced_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE price_source_entries ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE price_source_entries ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE price_sources ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE price_sources ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE procurement_approvals ALTER COLUMN approved_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE procurement_audit_log ALTER COLUMN occurred_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE procurement_orders ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE procurement_orders ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE product_identifiers ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE product_identifiers ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE product_identifiers_legacy ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE product_reviews ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE product_reviews ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE products ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE purchase_order_items ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE purchase_orders ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE purchase_orders ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE purchase_request_items ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE purchase_requests ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE purchase_requests ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE reconciliation_batches ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE reconciliation_batches ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE reconciliation_items ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE resolution_attempts ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE revoked_tokens ALTER COLUMN revoked_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE rfid_events ALTER COLUMN read_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE rfq_suppliers ALTER COLUMN invited_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE rfqs ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE rfqs ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE routing_audit ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE routing_exceptions ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE seller_advance_entries ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE seller_offers ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE seller_offers ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE settlement_batch_items ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE settlement_batches ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE settlement_batches ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE settlement_payments ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE shipment_booking_log ALTER COLUMN attempted_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE shipment_plan_quotes ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE shipment_plans ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE shipment_plans ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE shipments ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE shipments ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE supplier_invoice_lines ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE supplier_invoices ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE supplier_invoices ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE supplier_locations ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE supplier_locations ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE supplier_payable_entries ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE supplier_quotes ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE supplier_quotes ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE suppliers ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE suppliers ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE sync_jobs ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE sync_run_items ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE sync_runs ALTER COLUMN started_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE sync_schedule ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE tax_categories ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE tax_org_exemptions ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE tax_product_assignments ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE tax_rates ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE three_way_matches ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE three_way_matches ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE users ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE warehouse_locations ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE webhook_deliveries ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE webhook_deliveries ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE webhook_delivery_attempts ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE webhook_events ALTER COLUMN processed_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
ALTER TABLE webhook_subscriptions ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE webhook_subscriptions ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE welfare_ledger_entries ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE welfare_plan_members ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE welfare_plans ALTER COLUMN created_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
ALTER TABLE welfare_plans ALTER COLUMN updated_at SET DEFAULT to_char(timezone('UTC', now()), 'YYYY-MM-DD HH24:MI:SS');
