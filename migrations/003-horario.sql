ALTER TABLE clientes ADD COLUMN horario TEXT CHECK (horario IS NULL OR (length(horario)=5 AND horario BETWEEN '00:00' AND '23:59' AND horario GLOB '[0-2][0-9]:[0-5][0-9]'));
