CREATE TABLE IF NOT EXISTS aparelho (
 id INTEGER PRIMARY KEY CHECK(id=1), chave TEXT NOT NULL, lat REAL,lng REAL, instante INTEGER, precisao REAL
);
CREATE TABLE IF NOT EXISTS eventos_app (id TEXT PRIMARY KEY, criado INTEGER DEFAULT (unixepoch()));
