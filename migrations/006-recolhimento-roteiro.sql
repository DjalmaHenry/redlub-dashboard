ALTER TABLE recolhimentos ADD COLUMN km_inicio REAL;
ALTER TABLE recolhimentos ADD COLUMN km_fim REAL;

INSERT OR IGNORE INTO recolhimentos(id,dia)
SELECT id,dia FROM rotas
WHERE concluido IS NULL AND expira>=date('now','-3 hours');

CREATE TRIGGER IF NOT EXISTS recolhimento_novo_roteiro
AFTER INSERT ON rotas
BEGIN
  INSERT INTO recolhimentos(id,dia) VALUES(NEW.id,NEW.dia);
END;
