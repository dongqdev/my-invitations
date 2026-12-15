import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * 슬러그별 "예식 일시 + (선택) 통보용 이메일" 메타데이터 저장소.
 *
 * 목적은 자동삭제: 예식일로부터 3일이 지난 청첩장을 Cron이 자동으로 지운다(owner가 있는
 * 건만 — `lib/autoDelete.ts`). 이 파일은 그 슬러그의 예식일시(+선택 이메일)만 기억한다.
 *
 * (CF 이관) 서버 로컬 fs에서 Cloudflare D1(테이블 `invitation_meta`, slug→JSON)로 전환.
 * 자동삭제 스케줄러는 CF Cron Trigger(`worker.ts`의 scheduled → runAutoDelete)로 돈다.
 * 과거의 30일/7일 경고 메일 설계는 "예식 3일 후 삭제 + 완료 메일에서 사전 고지"로 정리하며
 * 폐지했다(별도 경고 메일 없음). 서버 전용 모듈.
 */

function assertSafeSlug(slug: string): void {
  if (!slug || slug.includes('/') || slug.includes('\\') || slug.includes('..')) {
    throw new Error(`유효하지 않은 슬러그입니다: ${JSON.stringify(slug)}`);
  }
}

function db(): D1Database {
  return getCloudflareContext().env.my_invitations;
}

export interface InvitationMeta {
  /** "YYYY-MM-DDTHH:mm" 형식(datetime-local 값 그대로, KST 벽시계 시각). */
  weddingDateTime: string;
  /** 자동삭제 사전 경고/링크 안내를 받을 이메일. 없으면 조용히 삭제만 한다. */
  email?: string;
  /** confirm이 이 메타를 쓴 시각(ISO). 디버깅/감사용. */
  publishedAt: string;
  /**
   * 운영자가 /admin에서 지정·연장한 만료 인스턴트(epoch ms). JSON data가 아니라 별도
   * 컬럼(invitation_meta.expires_at)에 저장된다. null = 미지정(= 예식일+3일 폴백).
   */
  expiresAt?: number | null;
}

export async function saveInvitationMeta(
  slug: string,
  data: Omit<InvitationMeta, 'publishedAt'>,
): Promise<void> {
  assertSafeSlug(slug);
  const meta: InvitationMeta = { ...data, publishedAt: new Date().toISOString() };
  await db()
    .prepare(
      'INSERT INTO invitation_meta (slug, data, updated_at) VALUES (?1, ?2, ?3) ' +
        'ON CONFLICT(slug) DO UPDATE SET data = ?2, updated_at = ?3',
    )
    .bind(slug, JSON.stringify(meta), Date.now())
    .run();
}

export async function getInvitationMeta(slug: string): Promise<InvitationMeta | null> {
  assertSafeSlug(slug);
  const row = await db()
    .prepare('SELECT data, expires_at FROM invitation_meta WHERE slug = ?1')
    .bind(slug)
    .first<{ data: string; expires_at: number | null }>();
  if (!row) return null;
  const meta = JSON.parse(row.data) as InvitationMeta;
  return { ...meta, expiresAt: row.expires_at ?? null };
}

/**
 * 운영자가 지정한 만료 인스턴트(epoch ms)를 저장한다. null이면 지정 해제(= 예식+3일 폴백).
 * 메타 행이 없던 레거시 청첩장이면 최소 메타를 만들어 함께 기록한다.
 */
export async function setInvitationExpiresAt(
  slug: string,
  expiresAt: number | null,
): Promise<void> {
  assertSafeSlug(slug);
  const now = Date.now();
  const res = await db()
    .prepare('UPDATE invitation_meta SET expires_at = ?2, updated_at = ?3 WHERE slug = ?1')
    .bind(slug, expiresAt, now)
    .run();
  if ((res.meta?.changes ?? 0) === 0) {
    const fallbackMeta: InvitationMeta = {
      weddingDateTime: '',
      publishedAt: new Date(now).toISOString(),
    };
    await db()
      .prepare(
        'INSERT INTO invitation_meta (slug, data, updated_at, expires_at) VALUES (?1, ?2, ?3, ?4) ' +
          'ON CONFLICT(slug) DO UPDATE SET expires_at = ?4, updated_at = ?3',
      )
      .bind(slug, JSON.stringify(fallbackMeta), now, expiresAt)
      .run();
  }
}

export async function deleteInvitationMeta(slug: string): Promise<void> {
  assertSafeSlug(slug);
  await db().prepare('DELETE FROM invitation_meta WHERE slug = ?1').bind(slug).run();
}
