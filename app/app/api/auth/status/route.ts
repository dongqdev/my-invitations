import { NextResponse } from 'next/server';
import { readGateSession } from '@/lib/sessionCookies';

/**
 * GET /api/auth/status → { verified, email }
 *
 * /create 페이지가 마운트 시 호출해 게이트 통과 여부를 확인한다. 인증돼 있으면 폼을
 * 바로 보여주고, 아니면 이메일 인증 UI를 먼저 보여준다.
 */
export async function GET() {
  const email = await readGateSession();
  return NextResponse.json({ verified: Boolean(email), email: email ?? null }, { status: 200 });
}
