import { NextResponse } from 'next/server';
import { verifyEmailCode, normalizeEmail } from '@/lib/emailCodeStore';
import { setGateSession } from '@/lib/sessionCookies';

/**
 * POST /api/auth/verify-code  { email, code }
 *
 * 게이트 2단계 — 코드를 검증하고, 통과하면 인증 이메일을 담은 서명 세션 쿠키(`mi_gate`,
 * 2시간)를 발급한다. 이후 /create 폼과 /api/confirm이 이 쿠키로 소유자를 식별한다.
 */

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    email?: unknown;
    code?: unknown;
  } | null;
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!email || !code) {
    return NextResponse.json({ error: '이메일과 코드를 모두 입력해주세요.' }, { status: 400 });
  }

  let result;
  try {
    result = await verifyEmailCode(email, code);
  } catch (error) {
    console.error('인증 코드 검증 실패', error);
    return NextResponse.json({ error: '인증 처리 중 오류가 발생했습니다.' }, { status: 500 });
  }

  if (!result.ok) {
    const messages: Record<string, string> = {
      not_found: '코드를 먼저 요청해주세요. 코드가 만료되었을 수도 있어요.',
      expired: '코드가 만료되었어요. 새 코드를 요청해주세요.',
      too_many_attempts: '시도 횟수를 초과했어요. 새 코드를 요청해주세요.',
      mismatch: '코드가 일치하지 않아요. 다시 확인해주세요.',
    };
    return NextResponse.json(
      { error: messages[result.reason] ?? '인증에 실패했어요.' },
      { status: 400 },
    );
  }

  await setGateSession(request, normalizeEmail(email));
  return NextResponse.json({ ok: true, email: normalizeEmail(email) }, { status: 200 });
}
