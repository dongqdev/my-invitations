import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * 청첩장 1건(slug)의 모든 흔적을 지우는 공용 삭제 로직.
 *
 * 삭제 API(`/api/edit/delete`, 수정 세션 인증)와 자동삭제 Cron(`lib/autoDelete.ts`)이
 * 공유한다. Cron은 OpenNext의 요청 컨텍스트 밖(`scheduled` 핸들러)에서 돌아
 * `getCloudflareContext()`를 쓸 수 없으므로, 바인딩(D1/R2)을 인자로 받는
 * `deleteInvitationWith`를 코어로 두고, 라우트 핸들러용 `deleteInvitation`은 그 위에
 * `getCloudflareContext()`로 env를 꺼내 넘기는 얇은 래퍼다.
 *
 * 지우는 대상:
 * - D1 5개 테이블(slug 키): accounts / contacts / invite_configs / invitation_meta /
 *   invitation_owners.
 * - R2 이미지(대표 + 갤러리): invite_configs에 저장된 공개 URL에서 키를 복원해 삭제한다
 *   (best-effort — 실패해도 D1 삭제는 진행한다).
 */

/** slug 오염값 차단(다른 store들과 동일 규약). */
function assertSafeSlug(slug: string): void {
  if (!slug || slug.includes('/') || slug.includes('\\') || slug.includes('..')) {
    throw new Error(`유효하지 않은 슬러그입니다: ${JSON.stringify(slug)}`);
  }
}

/** slug를 키로 쓰는 테이블 화이트리스트(값은 코드 상수라 SQL 인젝션 여지 없음). */
const SLUG_TABLES = [
  'accounts',
  'contacts',
  'invite_configs',
  'invitation_meta',
  'invitation_owners',
] as const;

export interface InvitationStoreEnv {
  db: D1Database;
  /** 이미지 정리용(없으면 R2 정리를 건너뛴다). */
  r2?: R2Bucket;
  /** 공개 URL → 키 복원에 쓰는 R2 공개 베이스(R2_PUBLIC_URL). */
  r2PublicUrl?: string;
}

export interface DeleteResult {
  slug: string;
  /** 삭제에 성공한 R2 오브젝트 수. */
  r2Deleted: number;
  /** 삭제를 시도했으나 실패한 R2 오브젝트 수(무시하고 진행). */
  r2Failed: number;
}

/** 저장된 공개 URL에서 R2 오브젝트를 지운다(best-effort). */
async function cleanupR2Images(
  env: InvitationStoreEnv,
  urls: string[],
): Promise<{ deleted: number; failed: number }> {
  if (!env.r2 || !env.r2PublicUrl || urls.length === 0) return { deleted: 0, failed: 0 };
  const base = env.r2PublicUrl.replace(/\/$/, '');
  let deleted = 0;
  let failed = 0;
  for (const url of urls) {
    // 우리 R2 공개 베이스로 시작하는 URL만 대상(외부 URL/빈 값은 건너뜀).
    if (!url || !url.startsWith(`${base}/`)) continue;
    const encodedKey = url.slice(base.length + 1).split('?')[0];
    let key: string;
    try {
      // uploadToR2가 세그먼트별 encodeURIComponent 했으므로 세그먼트별로 디코딩.
      key = encodedKey
        .split('/')
        .map((segment) => decodeURIComponent(segment))
        .join('/');
    } catch {
      failed += 1;
      continue;
    }
    try {
      await env.r2.delete(key);
      deleted += 1;
    } catch (error) {
      console.error('R2 이미지 삭제 실패(무시)', key, error);
      failed += 1;
    }
  }
  return { deleted, failed };
}

/** 바인딩을 명시적으로 받아 1건을 삭제한다(라우트/Cron 공용 코어). */
export async function deleteInvitationWith(
  env: InvitationStoreEnv,
  slug: string,
): Promise<DeleteResult> {
  assertSafeSlug(slug);

  // 1) 삭제 전에 이미지 URL을 모아둔다(invite_configs에서 직접 읽는다 —
  //    loadInviteConfig는 getCloudflareContext에 의존해 Cron에서 못 쓴다).
  let urls: string[] = [];
  try {
    const row = await env.db
      .prepare('SELECT data FROM invite_configs WHERE slug = ?1')
      .bind(slug)
      .first<{ data: string }>();
    if (row) {
      const cfg = JSON.parse(row.data) as {
        mainImageUrl?: string;
        galleryImageUrls?: string[];
      };
      urls = [cfg.mainImageUrl ?? '', ...(cfg.galleryImageUrls ?? [])].filter(Boolean);
    }
  } catch (error) {
    console.error('삭제 전 이미지 URL 조회 실패(무시)', slug, error);
  }

  // 2) R2 정리(best-effort).
  const r2 = await cleanupR2Images(env, urls);

  // 3) D1 5개 테이블에서 slug 행 삭제(배치).
  await env.db.batch(
    SLUG_TABLES.map((table) => env.db.prepare(`DELETE FROM ${table} WHERE slug = ?1`).bind(slug)),
  );

  return { slug, r2Deleted: r2.deleted, r2Failed: r2.failed };
}

/** 라우트 핸들러용 — 요청 컨텍스트에서 바인딩을 꺼내 `deleteInvitationWith`에 위임. */
export async function deleteInvitation(slug: string): Promise<DeleteResult> {
  const { env } = getCloudflareContext();
  return deleteInvitationWith(
    { db: env.my_invitations, r2: env.IMAGES_R2, r2PublicUrl: env.R2_PUBLIC_URL },
    slug,
  );
}
