-- Offline only. Archive, never drop. Reverse archive names before reactivation.
ALTER TABLE event_lead_history RENAME TO archived_event_lead_history;
ALTER TABLE event_leads RENAME TO archived_event_leads;
-- Retain non-destructive index infra_lead_history.
