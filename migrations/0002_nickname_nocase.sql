-- "Ana" y "ana" son el mismo nickname dentro de una sala.
-- Antes de crear el índice, los duplicados que ya existan reciben un sufijo para no romper la migración.
UPDATE participants SET nickname = nickname || ' (' || substr(id, 1, 4) || ')'
WHERE rowid NOT IN (SELECT MIN(rowid) FROM participants GROUP BY room_id, nickname COLLATE NOCASE);

CREATE UNIQUE INDEX idx_participants_nick_nocase ON participants (room_id, nickname COLLATE NOCASE);
