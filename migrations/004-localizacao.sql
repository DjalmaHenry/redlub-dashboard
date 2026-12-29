CREATE TABLE IF NOT EXISTS localizacao_motorista (
  rota TEXT PRIMARY KEY,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  precisao REAL,
  atualizado INTEGER NOT NULL
);
