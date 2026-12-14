import { NextResponse } from 'next/server';
import { requestEmailCode } from '@/lib/emailCodeStore';
import { sendEmailVerificationCode } from '@/lib/sendManageEmail';

/**
 * POST /api/auth/request-code  { email }
 *
 * 생성(/create) 진입 스팸 차단 게이트의 1단계 — 6자리 인증 코드를 발급·저장하고 Resend로
 * 발송한다. 응답은 성공 여부(+재발송 쿨다운)만 돌려주고 코드 평문은 절대 노출하지 않는다.
 * 레이트리밋(이메일당 60초)에 걸리면 429.
 */

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  if (!EMAIL_PATTERN.test(email)) {
    return NextResponse.json({ error: '올바른 이메일 주소를 입력해주세요.' }, { status: 400 });
  }

  let result;
  try {
    result = await requestEmailCode(email);
  } catch (error) {
    console.error('인증 코드 발급 실패', error);
    return NextResponse.json({ error: '인증 코드를 발급하지 못했습니다.' }, { status: 500 });
  }

  if (!result.ok) {
    return NextResponse.json(
      {
        error: '방금 코드를 보냈어요. 잠시 후 다시 시도해주세요.',
        retryAfterMs: result.retryAfterMs,
      },
      { status: 429 },
    );
  }

  // 코드는 메일로만 전달한다 — 발송 실패는 사용자에게 알려 재시도를 유도한다(생성 게이트라
  // best-effort로 넘기지 않는다).
  const sent = await sendEmailVerificationCode(email, result.code);
  if (!sent.sent) {
    console.error('인증 코드 발송 실패', sent.reason);
    return NextResponse.json(
      { error: '인증 코드 메일 발송에 실패했어요. 잠시 후 다시 시도해주세요.' },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true }, { status: 200 });
}
