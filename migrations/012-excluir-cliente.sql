ALTER TABLE clientes ADD COLUMN excluido_em TEXT;
CREATE TRIGGER validar_cliente_parada BEFORE INSERT ON paradas
WHEN NOT EXISTS (SELECT 1 FROM clientes WHERE id=NEW.cliente AND excluido_em IS NULL)
BEGIN
  SELECT RAISE(ABORT,'Cliente indisponível');
END;
