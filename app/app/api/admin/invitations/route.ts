import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { readAdminSession } from '@/lib/sessionCookies';
import { effectiveExpiryMs } from '@/lib/autoDelete';

/**
 * GET /api/admin/invitations — 운영자 전용 전체 청첩장 목록.
 *
 * invite_configs(청첩장 데이터)를 기준으로 invitation_meta(예식일/만료) · invitation_owners
 * (소유 이메일/생성일)를 LEFT JOIN 한다. 소유자 행이 없는 레거시 건도 모두 보여주되,
 * autoDeletes(자동삭제 대상) 플래그로 구분한다(owner 없는 건은 자동삭제 제외).
 *
 * 만료예정일(expiresAt)은 운영자 지정값(expires_at 컬럼)이 있으면 그 값, 없으면 "예식+3일"
 * 폴백으로 계산해 effectiveExpiresAt으로 함께 내린다. 검색/정렬은 데이터가 작아 클라이언트가 한다.
 */

interface ListRow {
  slug: string;
  config: string;
  config_updated_at: number;
  meta: string | null;
  expires_at: number | null;
  owner_email: string | null;
  owner_created_at: number | null;
}

export interface AdminInvitationItem {
  slug: string;
  title: string;
  groomName: string;
  brideName: string;
  ownerEmail: string | null;
  /** 생성 시각(epoch ms) — 소유자 행의 created_at, 없으면 청첩장 데이터 updated_at. */
  createdAt: number;
  /** "YYYY-MM-DDTHH:mm" 예식 일시(없으면 빈 문자열). */
  weddingDateTime: string;
  /** 운영자가 지정한 만료값(epoch ms) 또는 null(미지정 → 폴백). */
  expiresAt: number | null;
  /** 실효 만료 인스턴트(epoch ms) 또는 null(지정값 없음 + 예식일 해석불가 → 영구 보존). */
  effectiveExpiresAt: number | null;
  /** 자동삭제 대상 여부(소유자 행이 있어야 대상). */
  autoDeletes: boolean;
}

export async function GET() {
  if (!(await readAdminSession())) {
    return NextResponse.json({ error: '관리자 인증이 필요합니다.' }, { status: 401 });
  }

  const { env } = getCloudflareContext();
  const res = await env.my_invitations
    .prepare(
      'SELECT c.slug AS slug, c.data AS config, c.updated_at AS config_updated_at, ' +
        'm.data AS meta, m.expires_at AS expires_at, ' +
        'o.owner_email AS owner_email, o.created_at AS owner_created_at ' +
        'FROM invite_configs c ' +
        'LEFT JOIN invitation_meta m ON m.slug = c.slug ' +
        'LEFT JOIN invitation_owners o ON o.slug = c.slug',
    )
    .all<ListRow>();
  const rows = res.results ?? [];

  const items: AdminInvitationItem[] = rows.map((row) => {
    let title = '';
    let groomName = '';
    let brideName = '';
    try {
      const cfg = JSON.parse(row.config) as {
        title?: string;
        groomName?: string;
        brideName?: string;
      };
      title = cfg.title ?? '';
      groomName = cfg.groomName ?? '';
      brideName = cfg.brideName ?? '';
    } catch {
      // 손상된 데이터는 빈 값으로 둔다(목록에는 노출).
    }

    let weddingDateTime = '';
    if (row.meta) {
      try {
        weddingDateTime =
          (JSON.parse(row.meta) as { weddingDateTime?: string }).weddingDateTime ?? '';
      } catch {
        weddingDateTime = '';
      }
    }

    const effective = effectiveExpiryMs(row.expires_at, weddingDateTime);
    return {
      slug: row.slug,
      title,
      groomName,
      brideName,
      ownerEmail: row.owner_email,
      createdAt: row.owner_created_at ?? row.config_updated_at,
      weddingDateTime,
      expiresAt: row.expires_at ?? null,
      effectiveExpiresAt: Number.isNaN(effective) ? null : effective,
      autoDeletes: row.owner_email !== null,
    };
  });

  items.sort((a, b) => b.createdAt - a.createdAt);
  return NextResponse.json({ items }, { status: 200 });
}
