CREATE TABLE event_leads (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 tracking TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL, phone TEXT NOT NULL, occasion TEXT NOT NULL,
 wanted TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity>0),
 need_date TEXT NOT NULL, description TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('new','contact','quoted','closed','rejected')),
 owner_id INTEGER REFERENCES users(id), note TEXT NOT NULL DEFAULT '',
 organization_id INTEGER REFERENCES organizations(id),
 created_at TEXT NOT NULL
);
CREATE TABLE event_lead_history (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 lead_id INTEGER NOT NULL REFERENCES event_leads(id),
 actor_id INTEGER REFERENCES users(id),
 status TEXT NOT NULL, owner_id INTEGER REFERENCES users(id), note TEXT NOT NULL,
 created_at TEXT NOT NULL
);
CREATE INDEX infra_lead_history ON event_lead_history(lead_id,id);
