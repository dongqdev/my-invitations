import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * 슬러그별 "예식 일시 + (선택) 통보용 이메일" 메타데이터 저장소.
 *
 * 목적은 자동삭제: 예식일로부터 30일이 지난 청첩장을 스케줄러가 자동으로 지운다.
 * 슬러그는 그대로 두고(기존 공유 링크 보존), 이 파일이 그 슬러그의 예식일시만 기억한다.
 *
 * (CF 이관) 서버 로컬 fs에서 Cloudflare D1(테이블 `invitation_meta`, slug→JSON)로 전환.
 * 자동삭제 스케줄러는 CF Cron Trigger로 별도 이관 예정. 서버 전용 모듈.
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
  /** 삭제 7일 전 경고 메일을 이미 보냈으면 true — 스케줄러가 매일 돌아도 중복 발송하지 않는다. */
  warnedAt?: string;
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
    .prepare('SELECT data FROM invitation_meta WHERE slug = ?1')
    .bind(slug)
    .first<{ data: string }>();
  return row ? (JSON.parse(row.data) as InvitationMeta) : null;
}

/** 스케줄러가 전체 슬러그를 순회할 때 쓴다. */
export async function listInvitationSlugs(): Promise<string[]> {
  const res = await db().prepare('SELECT slug FROM invitation_meta').all<{ slug: string }>();
  return (res.results ?? []).map((r) => r.slug);
}

export async function markWarned(slug: string): Promise<void> {
  const meta = await getInvitationMeta(slug);
  if (!meta) return;
  await saveInvitationMeta(slug, { ...meta, warnedAt: new Date().toISOString() });
}

export async function deleteInvitationMeta(slug: string): Promise<void> {
  assertSafeSlug(slug);
  await db().prepare('DELETE FROM invitation_meta WHERE slug = ?1').bind(slug).run();
}
