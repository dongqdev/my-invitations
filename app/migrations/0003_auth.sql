-- Phase 1 인증/소유권: 이메일 인증 코드(생성 진입 스팸 차단) + 청첩장 소유권/관리코드.
--
-- email_codes: 이메일당 최신 코드 1개(email PK로 덮어쓰기). 코드 평문을 저장하지만
--   일회성·단수명(10분)·시도제한(5회)이라 인증 UX상 불가피하다 — 영구 비밀(관리코드/
--   토큰)은 절대 평문 저장하지 않는다(아래 invitation_owners는 해시만 저장).
-- invitation_owners: 청첩장(slug)별 소유 이메일 + 관리(수정)코드 해시 + 원클릭 수정
--   토큰 해시. 관리코드/토큰은 SHA-256 해시로만 저장하고 평문은 발급 순간에만 노출한다.
CREATE TABLE IF NOT EXISTS email_codes (
  email TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS invitation_owners (
  slug TEXT PRIMARY KEY,
  owner_email TEXT NOT NULL,
  manage_code_hash TEXT NOT NULL,
  edit_token_hash TEXT,
  created_at INTEGER NOT NULL
);

-- 원클릭 수정 링크(/edit/<토큰>)는 토큰 해시로 역조회하므로 인덱스를 둔다.
CREATE INDEX IF NOT EXISTS idx_invitation_owners_edit_token
  ON invitation_owners (edit_token_hash);
