import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { BankAccountInfo, ParentAccountKey, WeddingAccounts } from './accountTypes';

/**
 * 계좌 정보(신랑/신부 본인 + 혼주 4그룹) 저장소.
 *
 * (CF 이관) 기존 서버 로컬 fs(`/root/.my-invitations-accounts/<slug>.json`)에서
 * Cloudflare D1(테이블 `accounts`, slug→JSON)로 전환. 계좌번호는 여전히 public git에
 * 절대 들어가지 않고, 조회 API(`/api/accounts/<slug>`) 뒤에서만 D1로 읽는다. R2(공개
 * 버킷)는 쓰지 않는다(공개 서빙되므로 부적합) — D1은 바인딩으로만 접근돼 공개되지 않는다.
 *
 * 타입(`BankAccountInfo`/`WeddingAccounts`/`ParentAccountKey`)은 순수 타입이라
 * 클라이언트도 쓸 수 있게 `./accountTypes`로 분리돼 있다 — 이 파일은 재수출만 한다.
 */

export type { BankAccountInfo, ParentAccountKey, WeddingAccounts };

/** 슬러그를 키로만 쓰지만, 혹시 모를 오염값을 걸러낸다(경로 순회 방지는 더 이상 필요 없으나 유효성은 유지). */
function assertSafeSlug(slug: string): void {
  if (!slug || slug.includes('/') || slug.includes('\\') || slug.includes('..')) {
    throw new Error(`유효하지 않은 슬러그입니다: ${JSON.stringify(slug)}`);
  }
}

function db(): D1Database {
  return getCloudflareContext().env.my_invitations;
}

/** 슬러그 키로 계좌 정보를 저장한다(있으면 덮어쓴다). */
export async function saveAccounts(slug: string, data: WeddingAccounts): Promise<void> {
  assertSafeSlug(slug);
  await db()
    .prepare(
      'INSERT INTO accounts (slug, data, updated_at) VALUES (?1, ?2, ?3) ' +
        'ON CONFLICT(slug) DO UPDATE SET data = ?2, updated_at = ?3',
    )
    .bind(slug, JSON.stringify(data), Date.now())
    .run();
}

/** 슬러그 키로 계좌 정보를 조회한다. 저장된 적 없으면 `null`을 반환한다. */
export async function getAccounts(slug: string): Promise<WeddingAccounts | null> {
  assertSafeSlug(slug);
  const row = await db()
    .prepare('SELECT data FROM accounts WHERE slug = ?1')
    .bind(slug)
    .first<{ data: string }>();
  return row ? (JSON.parse(row.data) as WeddingAccounts) : null;
}
