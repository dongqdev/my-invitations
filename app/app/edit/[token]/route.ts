import { NextResponse } from 'next/server';
import { verifyEditToken } from '@/lib/invitationOwnerStore';
import { buildEditSessionCookie } from '@/lib/sessionCookies';

/**
 * GET /edit/<token> — 원클릭 수정 링크.
 *
 * 토큰을 해시 대조해 통과하면 수정 세션 쿠키(`mi_edit`)를 발급하고 수정 폼(/edit/form)으로
 * 리다이렉트한다. 토큰이 틀리면 수동 입력 페이지(/edit)로 보내며 사유를 쿼리로 알린다.
 * (정적 세그먼트 `/edit/form`이 이 동적 `[token]`보다 우선 매칭되므로 폼 경로와 충돌하지 않는다.)
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;

  let owner;
  try {
    owner = await verifyEditToken(token);
  } catch (error) {
    console.error('수정 토큰 검증 실패', error);
    return NextResponse.redirect(new URL('/edit?error=server', request.url));
  }

  if (!owner) {
    return NextResponse.redirect(new URL('/edit?error=invalid', request.url));
  }

  // 리다이렉트 응답에 쿠키를 직접 붙인다(스토어 병합에 의존하지 않음).
  const response = NextResponse.redirect(new URL('/edit/form', request.url));
  const cookie = await buildEditSessionCookie(request, owner.slug, owner.ownerEmail);
  response.cookies.set(cookie.name, cookie.value, cookie.options);
  return response;
}
