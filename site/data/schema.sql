-- بيت الهنا: مخطط البيانات (متوافق مع Postgres و SQLite). جاهز للاستخدام مع Neon / Turso / D1 لما تقرر.
-- لا يتم رفعه لأي خدمة الآن.
CREATE TABLE IF NOT EXISTS quiz_players (
  id            TEXT PRIMARY KEY,            -- uuid من المتصفح
  created_at    TEXT NOT NULL,               -- ISO
  name          TEXT NOT NULL,
  phone         TEXT NOT NULL,               -- 01XXXXXXXXX
  gender        TEXT CHECK (gender IN ('male','female','na')),
  birth_year    INTEGER CHECK (birth_year BETWEEN 1930 AND 2015),
  area          TEXT NOT NULL,               -- مفتاح المنطقة: cairo, alex ...
  heard_from    TEXT NOT NULL,               -- facebook, instagram, tiktok, friend, google, returning, other
  consent       INTEGER NOT NULL CHECK (consent = 1),
  gift_id       TEXT NOT NULL,               -- tea | honey | olive
  score         INTEGER NOT NULL,
  claimed_at    TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS quiz_players_phone ON quiz_players (phone);
CREATE INDEX IF NOT EXISTS quiz_players_area ON quiz_players (area);
