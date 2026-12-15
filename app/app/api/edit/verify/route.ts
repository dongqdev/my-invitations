import { NextResponse } from 'next/server';
import { verifyManageCode } from '@/lib/invitationOwnerStore';
import { setEditSession } from '@/lib/sessionCookies';

/**
 * POST /api/edit/verify  { slug, code }
 *
 * 수동 수정 경로(/edit) — 슬러그 + 관리코드를 대조해 통과하면 수정 세션 쿠키(`mi_edit`)를
 * 발급한다. 이후 /edit/form 과 /api/confirm(수정 모드)이 이 쿠키로 대상 청첩장을 식별한다.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    slug?: unknown;
    code?: unknown;
  } | null;
  const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!slug || !code) {
    return NextResponse.json({ error: '슬러그와 관리 코드를 모두 입력해주세요.' }, { status: 400 });
  }

  let owner;
  try {
    owner = await verifyManageCode(slug, code);
  } catch (error) {
    console.error('관리코드 검증 실패', error);
    return NextResponse.json({ error: '검증 중 오류가 발생했습니다.' }, { status: 500 });
  }

  if (!owner) {
    return NextResponse.json(
      { error: '슬러그 또는 관리 코드가 올바르지 않아요.' },
      { status: 403 },
    );
  }

  await setEditSession(request, owner.slug, owner.ownerEmail);
  return NextResponse.json({ ok: true, slug: owner.slug }, { status: 200 });
}
