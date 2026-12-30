CREATE TABLE IF NOT EXISTS base(id INTEGER PRIMARY KEY,endereco TEXT,lat REAL,lng REAL);
CREATE TABLE IF NOT EXISTS clientes(id INTEGER PRIMARY KEY,nome TEXT,regiao TEXT,dias INTEGER,ultima TEXT,contato TEXT,obs TEXT,endereco TEXT,lat REAL,lng REAL,fonte TEXT);
CREATE TABLE IF NOT EXISTS recolhimentos(id TEXT PRIMARY KEY,dia TEXT NOT NULL,litros REAL,km REAL,detergente REAL,motorista INTEGER,cliente INTEGER,km_inicio REAL,km_fim REAL);
CREATE TABLE IF NOT EXISTS rotas(id TEXT PRIMARY KEY, dia TEXT NOT NULL, minutos INTEGER, expira TEXT);
CREATE TRIGGER IF NOT EXISTS recolhimento_novo_roteiro AFTER INSERT ON rotas
BEGIN
  INSERT INTO recolhimentos(id,dia) VALUES(NEW.id,NEW.dia);
END;
CREATE TABLE IF NOT EXISTS paradas(rota TEXT,cliente INTEGER,ordem INTEGER,feito TEXT,lat REAL,lng REAL,PRIMARY KEY(rota,cliente));
CREATE UNIQUE INDEX IF NOT EXISTS pendente ON paradas(cliente) WHERE feito IS NULL;
CREATE TRIGGER IF NOT EXISTS registrar AFTER UPDATE OF feito ON paradas WHEN OLD.feito IS NULL AND NEW.feito IS NOT NULL BEGIN UPDATE clientes SET ultima=max(coalesce(ultima,''),date(NEW.feito,'-3 hours')) WHERE id=NEW.cliente; END;
CREATE TABLE IF NOT EXISTS acesso(id INTEGER PRIMARY KEY, salt TEXT, senha TEXT, temporaria INTEGER, validade INTEGER, sessao TEXT, expira INTEGER);
CREATE TABLE IF NOT EXISTS tentativas(ip TEXT PRIMARY KEY, minuto INTEGER, total INTEGER);

CREATE TABLE IF NOT EXISTS nomes_ovu(id INTEGER PRIMARY KEY,original TEXT);
