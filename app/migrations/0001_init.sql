-- my-invitations: 3개 slug→JSON 저장소 (기존 fs 기반 accountStore/contactStore/inviteConfig 대체)
CREATE TABLE IF NOT EXISTS accounts (
  slug TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS contacts (
  slug TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS invite_configs (
  slug TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
