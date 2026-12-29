CREATE TABLE IF NOT EXISTS financeiro (
  id TEXT PRIMARY KEY NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('despesa', 'receita')),
  descricao TEXT NOT NULL,
  pessoa TEXT NOT NULL,
  conta TEXT NOT NULL,
  documento TEXT NOT NULL,
  movimento TEXT NOT NULL,
  vencimento TEXT NOT NULL,
  liquidacao TEXT,
  valor_centavos INTEGER NOT NULL CHECK (valor_centavos > 0),
  observacao TEXT NOT NULL,
  excluido INTEGER NOT NULL DEFAULT 0 CHECK (excluido IN (0, 1))
);
