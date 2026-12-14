import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { ContactKey, WeddingContacts } from './contactTypes';

/**
 * 연락처(전화번호) 저장소 — `accountStore.ts`와 같은 패턴. (CF 이관) 서버 로컬 fs에서
 * Cloudflare D1(테이블 `contacts`, slug→JSON)로 전환. 전화번호도 개인정보라 public git에
 * 넣지 않고 조회 API(`/api/contacts/<slug>`) 뒤에서만 D1로 읽는다.
 */

export type { ContactKey, WeddingContacts };

function assertSafeSlug(slug: string): void {
  if (!slug || slug.includes('/') || slug.includes('\\') || slug.includes('..')) {
    throw new Error(`유효하지 않은 슬러그입니다: ${JSON.stringify(slug)}`);
  }
}

function db(): D1Database {
  return getCloudflareContext().env.my_invitations;
}

export async function saveContacts(slug: string, data: WeddingContacts): Promise<void> {
  assertSafeSlug(slug);
  await db()
    .prepare(
      'INSERT INTO contacts (slug, data, updated_at) VALUES (?1, ?2, ?3) ' +
        'ON CONFLICT(slug) DO UPDATE SET data = ?2, updated_at = ?3',
    )
    .bind(slug, JSON.stringify(data), Date.now())
    .run();
}

export async function getContacts(slug: string): Promise<WeddingContacts | null> {
  assertSafeSlug(slug);
  const row = await db()
    .prepare('SELECT data FROM contacts WHERE slug = ?1')
    .bind(slug)
    .first<{ data: string }>();
  return row ? (JSON.parse(row.data) as WeddingContacts) : null;
}
