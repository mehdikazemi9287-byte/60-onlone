CREATE TABLE attribute_tiles (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 attribute_id INTEGER NOT NULL UNIQUE REFERENCES attribute_definitions(id),
 unit_label TEXT NOT NULL,
 show_tile INTEGER NOT NULL CHECK(show_tile IN (0,1))
);
