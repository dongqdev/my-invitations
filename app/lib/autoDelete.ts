import { deleteInvitationWith, type InvitationStoreEnv } from './deleteInvitation';

/**
 * 자동삭제(Cron) 로직 — 매일 1회 스케줄 핸들러(`worker.ts`의 scheduled)가 호출한다.
 *
 * 규칙: **invitation_owners 행이 있는** 청첩장만 대상으로, 예식일시(invitation_meta의
 * weddingDateTime) + 3일이 지난 건을 삭제한다.
 *
 * ★ 안전장치: owner 행이 없는 레거시 청첩장(예: 초기 수동 등록건)은 예식일이 지났어도
 * 절대 삭제하지 않는다 — invitation_owners와의 INNER JOIN으로만 대상을 고르므로 owner가
 * 없으면 애초에 후보에 오르지 않는다. 날짜를 해석할 수 없는 건도 보존한다(삭제 안 함).
 *
 * scheduled 핸들러는 OpenNext 요청 컨텍스트 밖이라 getCloudflareContext()를 못 쓴다 —
 * 바인딩(env)을 인자로 받아 deleteInvitationWith 코어에 넘긴다.
 */

/** 예식 후 보존 기간: 3일. */
export const GRACE_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * datetime-local 값("YYYY-MM-DDTHH:mm", KST 벽시계)을 UTC 인스턴트(ms)로 바꾼다.
 * KST(+09:00)를 명시해 파싱한다. 해석 불가면 NaN(→ 보존).
 */
export function weddingInstantMs(weddingDateTime: string): number {
  if (!weddingDateTime) return NaN;
  const withSeconds = /T\d{2}:\d{2}$/.test(weddingDateTime)
    ? `${weddingDateTime}:00`
    : weddingDateTime;
  return Date.parse(`${withSeconds}+09:00`);
}

/**
 * 실효 만료 인스턴트(epoch ms)를 계산한다 — 자동삭제·표시 공용 규칙.
 *   - expiresAt(운영자 지정값)이 있으면 그 값을 그대로 쓴다(예식일 무관).
 *   - 없으면 "예식일 + 3일"로 폴백 계산한다.
 *   - 둘 다 불가(지정값 없음 + 예식일 해석불가)면 NaN(→ 보존, 삭제 안 함).
 */
export function effectiveExpiryMs(
  expiresAt: number | null | undefined,
  weddingDateTime: string,
): number {
  if (typeof expiresAt === 'number' && Number.isFinite(expiresAt)) return expiresAt;
  const wedMs = weddingInstantMs(weddingDateTime);
  return Number.isNaN(wedMs) ? NaN : wedMs + GRACE_MS;
}

/** scheduled 핸들러가 넘기는 env의 최소 형태. */
export interface AutoDeleteEnv {
  my_invitations: D1Database;
  IMAGES_R2?: R2Bucket;
  R2_PUBLIC_URL?: string;
}

export interface AutoDeleteSummary {
  /** owner가 있는 청첩장 수(검사 대상). */
  scanned: number;
  /** 실제로 삭제한 slug 목록. */
  deleted: string[];
  /** 예식일시를 해석할 수 없어 보존한 수. */
  skippedNoDate: number;
  /** 아직 3일이 지나지 않아 보존한 수. */
  skippedNotDue: number;
  /** 삭제 중 오류가 난 수(무시하고 계속). */
  errors: number;
}

export async function runAutoDelete(
  env: AutoDeleteEnv,
  now: number = Date.now(),
): Promise<AutoDeleteSummary> {
  const store: InvitationStoreEnv = {
    db: env.my_invitations,
    r2: env.IMAGES_R2,
    r2PublicUrl: env.R2_PUBLIC_URL,
  };

  // owner가 있는 청첩장만(INNER JOIN) — 레거시(owner 없음)는 후보에서 제외돼 보존된다.
  const res = await env.my_invitations
    .prepare(
      'SELECT m.slug AS slug, m.data AS data, m.expires_at AS expires_at FROM invitation_meta m ' +
        'JOIN invitation_owners o ON o.slug = m.slug',
    )
    .all<{ slug: string; data: string; expires_at: number | null }>();
  const rows = res.results ?? [];

  const summary: AutoDeleteSummary = {
    scanned: rows.length,
    deleted: [],
    skippedNoDate: 0,
    skippedNotDue: 0,
    errors: 0,
  };

  for (const row of rows) {
    let weddingDateTime = '';
    try {
      weddingDateTime =
        (JSON.parse(row.data) as { weddingDateTime?: string }).weddingDateTime ?? '';
    } catch {
      weddingDateTime = '';
    }
    // 운영자 지정 만료값(expires_at)이 있으면 그 값, 없으면 예식+3일 폴백.
    const expiryMs = effectiveExpiryMs(row.expires_at, weddingDateTime);
    if (Number.isNaN(expiryMs)) {
      summary.skippedNoDate += 1; // 지정값 없음 + 날짜 불명 → 보존
      continue;
    }
    if (now <= expiryMs) {
      summary.skippedNotDue += 1; // 아직 만료 전 → 보존
      continue;
    }
    try {
      await deleteInvitationWith(store, row.slug);
      summary.deleted.push(row.slug);
    } catch (error) {
      console.error('[auto-delete] 삭제 실패', row.slug, error);
      summary.errors += 1;
    }
  }

  console.log(
    `[auto-delete] scanned=${summary.scanned} deleted=${summary.deleted.length} ` +
      `skippedNoDate=${summary.skippedNoDate} skippedNotDue=${summary.skippedNotDue} errors=${summary.errors}`,
  );
  return summary;
}
