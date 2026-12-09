CREATE TABLE rooms (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT,
  host_token_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active', -- active | closed
  settings TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  last_activity INTEGER NOT NULL
);

CREATE TABLE participants (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  token_hash TEXT NOT NULL,
  nickname TEXT NOT NULL,
  color TEXT NOT NULL,
  joined_at INTEGER NOT NULL,
  UNIQUE (room_id, nickname)
);

CREATE TABLE queue_items (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  participant_id TEXT NOT NULL REFERENCES participants(id),
  youtube_id TEXT NOT NULL,
  title TEXT NOT NULL,
  channel TEXT,
  thumbnail TEXT,
  position REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued', -- queued | playing | sung | skipped | error
  added_at INTEGER NOT NULL
);

CREATE INDEX idx_queue_room ON queue_items (room_id, status, position);
