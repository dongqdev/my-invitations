import { NextResponse } from 'next/server';
import { readAdminSession, setEditSession } from '@/lib/sessionCookies';
import { inviteConfigExists } from '@/lib/nerdkim/inviteConfig';
import { getOwner } from '@/lib/invitationOwnerStore';

/**
 * POST /api/admin/edit/<slug>
 *
 * 운영자가 특정 청첩장을 바로 수정할 수 있게, 관리자 세션을 확인한 뒤 해당 slug의
 * 수정 세션(mi_edit)을 발급한다. 이후 클라이언트가 /edit/form으로 이동하면 기존 수정
 * 플로우(GET /api/edit/data → 폼 → /api/confirm 덮어쓰기)가 그대로 재사용된다 — 관리코드
 * 평문 없이 운영자 권한만으로 진입하는 경로다. 소유자 행이 없는 레거시는 운영자 이메일을
 * 세션 이메일로 쓴다(수정 인가는 slug 기준이라 영향 없음).
 */
export async function POST(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const adminEmail = await readAdminSession();
  if (!adminEmail) {
    return NextResponse.json({ error: '관리자 인증이 필요합니다.' }, { status: 401 });
  }
  const { slug } = await params;
  if (!slug || slug.includes('/') || slug.includes('\\') || slug.includes('..')) {
    return NextResponse.json({ error: '유효하지 않은 슬러그입니다.' }, { status: 400 });
  }
  if (!(await inviteConfigExists(slug))) {
    return NextResponse.json({ error: '청첩장을 찾을 수 없습니다.' }, { status: 404 });
  }

  const owner = await getOwner(slug);
  await setEditSession(_request, slug, owner?.ownerEmail ?? adminEmail);
  return NextResponse.json({ ok: true, slug }, { status: 200 });
}
