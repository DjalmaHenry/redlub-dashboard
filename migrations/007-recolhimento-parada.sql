ALTER TABLE paradas ADD COLUMN litros REAL;
ALTER TABLE paradas ADD COLUMN detergente REAL;
ALTER TABLE paradas ADD COLUMN valor_motorista INTEGER;
ALTER TABLE paradas ADD COLUMN valor_cliente INTEGER;

CREATE TRIGGER IF NOT EXISTS recolhimento_com_coleta
AFTER UPDATE OF feito ON paradas
WHEN NEW.feito IS NOT NULL AND OLD.feito IS NULL
BEGIN
  INSERT OR IGNORE INTO recolhimentos(id,dia)
  SELECT id,dia FROM rotas WHERE id=NEW.rota;
END;
