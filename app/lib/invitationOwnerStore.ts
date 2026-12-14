import { getCloudflareContext } from '@opennextjs/cloudflare';
import { generateEditToken, generateManageCode, hashEditToken, hashManageCode } from './authCrypto';

/**
 * 청첩장 소유권/관리코드 저장소(D1 `invitation_owners`).
 *
 * 소유권 = 생성 시 인증한 이메일. 관리(수정)코드와 원클릭 수정 토큰은 "해시로만"
 * 저장하고(평문 금지) 발급 순간에만 호출자에게 평문을 돌려준다 — 그 평문은 화면/메일로만
 * 전달된다. 재발급 시 이전 관리코드·토큰은 해시가 교체돼 자동 무효화된다.
 */

function assertSafeSlug(slug: string): void {
  if (!slug || slug.includes('/') || slug.includes('\\') || slug.includes('..')) {
    throw new Error(`유효하지 않은 슬러그입니다: ${JSON.stringify(slug)}`);
  }
}

function db(): D1Database {
  return getCloudflareContext().env.my_invitations;
}

export interface InvitationOwner {
  slug: string;
  ownerEmail: string;
  createdAt: number;
}

interface OwnerRow {
  slug: string;
  owner_email: string;
  manage_code_hash: string;
  edit_token_hash: string | null;
  created_at: number;
}

/** 발급 결과 — 평문 관리코드/토큰은 여기서 단 한 번만 노출된다. */
export interface IssuedCredentials {
  manageCode: string;
  editToken: string;
}

/**
 * 소유권을 생성(또는 재발급)한다. 관리코드·수정토큰을 새로 만들어 해시만 저장하고,
 * 평문을 반환한다. 같은 slug로 다시 부르면 코드/토큰이 새로 발급돼 이전 것은 무효가 된다.
 */
export async function issueOwnerCredentials(
  slug: string,
  ownerEmail: string,
): Promise<IssuedCredentials> {
  assertSafeSlug(slug);
  const manageCode = generateManageCode();
  const editToken = generateEditToken();
  const manageHash = await hashManageCode(slug, manageCode);
  const tokenHash = await hashEditToken(editToken);
  const now = Date.now();

  await db()
    .prepare(
      'INSERT INTO invitation_owners (slug, owner_email, manage_code_hash, edit_token_hash, created_at) ' +
        'VALUES (?1, ?2, ?3, ?4, ?5) ' +
        'ON CONFLICT(slug) DO UPDATE SET owner_email = ?2, manage_code_hash = ?3, edit_token_hash = ?4',
    )
    .bind(slug, ownerEmail, manageHash, tokenHash, now)
    .run();

  return { manageCode, editToken };
}

/** 관리코드만 새로 발급(수정토큰도 함께 재발급해 일관성 유지). 분실 재발급 경로가 쓴다. */
export async function regenerateCredentials(slug: string): Promise<IssuedCredentials | null> {
  const owner = await getOwner(slug);
  if (!owner) return null;
  return issueOwnerCredentials(slug, owner.ownerEmail);
}

export async function getOwner(slug: string): Promise<InvitationOwner | null> {
  assertSafeSlug(slug);
  const row = await db()
    .prepare(
      'SELECT slug, owner_email, manage_code_hash, edit_token_hash, created_at FROM invitation_owners WHERE slug = ?1',
    )
    .bind(slug)
    .first<OwnerRow>();
  return row ? { slug: row.slug, ownerEmail: row.owner_email, createdAt: row.created_at } : null;
}

/** 관리코드 검증 — slug에 묶인 해시와 대조한다. 통과 시 소유자 정보를 돌려준다. */
export async function verifyManageCode(
  slug: string,
  code: string,
): Promise<InvitationOwner | null> {
  assertSafeSlug(slug);
  const row = await db()
    .prepare(
      'SELECT slug, owner_email, manage_code_hash, edit_token_hash, created_at FROM invitation_owners WHERE slug = ?1',
    )
    .bind(slug)
    .first<OwnerRow>();
  if (!row) return null;
  const candidate = await hashManageCode(slug, code.trim());
  if (candidate !== row.manage_code_hash) return null;
  return { slug: row.slug, ownerEmail: row.owner_email, createdAt: row.created_at };
}

/** 원클릭 수정 토큰 검증 — 토큰 해시로 역조회한다. 통과 시 대상 슬러그/소유자. */
export async function verifyEditToken(token: string): Promise<InvitationOwner | null> {
  const tokenHash = await hashEditToken(token.trim());
  const row = await db()
    .prepare(
      'SELECT slug, owner_email, manage_code_hash, edit_token_hash, created_at FROM invitation_owners WHERE edit_token_hash = ?1',
    )
    .bind(tokenHash)
    .first<OwnerRow>();
  return row ? { slug: row.slug, ownerEmail: row.owner_email, createdAt: row.created_at } : null;
}
