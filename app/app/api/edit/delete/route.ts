import { NextResponse } from 'next/server';
import { readEditSession, clearEditSession } from '@/lib/sessionCookies';
import { deleteInvitation } from '@/lib/deleteInvitation';

/**
 * POST /api/edit/delete
 *
 * 수정 화면의 '삭제' 버튼이 호출한다. 인가는 수정 세션(`mi_edit`)만으로 충분하다 —
 * 그 세션은 관리코드/원클릭 토큰으로 소유를 이미 증명했고, 삭제 대상 slug도 세션에
 * 들어 있어 클라이언트가 slug를 보낼 필요가 없다(세션의 slug만 삭제한다).
 *
 * 삭제 후 수정 세션 쿠키를 제거한다(지워진 청첩장의 세션을 남겨둘 이유가 없다).
 */
export async function POST() {
  const session = await readEditSession();
  if (!session) {
    return NextResponse.json(
      { error: '수정 세션이 없습니다. 관리 코드로 다시 인증해주세요.' },
      { status: 401 },
    );
  }

  try {
    const result = await deleteInvitation(session.slug);
    await clearEditSession();
    return NextResponse.json(
      { ok: true, slug: result.slug, r2Deleted: result.r2Deleted, r2Failed: result.r2Failed },
      { status: 200 },
    );
  } catch (error) {
    console.error('청첩장 삭제 실패', session.slug, error);
    return NextResponse.json({ error: '삭제 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
