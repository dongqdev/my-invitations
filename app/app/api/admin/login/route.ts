import { NextResponse } from 'next/server';
import { verifyAdminCredentials } from '@/lib/adminAuth';
import { setAdminSession } from '@/lib/sessionCookies';

/**
 * POST /api/admin/login  { email, password }
 *
 * 운영자 자격(env.ADMIN_EMAIL / env.ADMIN_PASSWORD)을 타이밍 안전하게 검증하고, 통과하면
 * 서명된 관리자 세션 쿠키(mi_admin, 8시간)를 발급한다. 실패는 사유를 구분하지 않고 401.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    email?: unknown;
    password?: unknown;
  } | null;
  const email = typeof body?.email === 'string' ? body.email : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password) {
    return NextResponse.json({ error: '이메일과 비밀번호를 입력해주세요.' }, { status: 400 });
  }

  let adminEmail: string | null;
  try {
    adminEmail = await verifyAdminCredentials(email, password);
  } catch (error) {
    console.error('관리자 자격 검증 실패', error);
    return NextResponse.json({ error: '로그인 처리 중 오류가 발생했습니다.' }, { status: 500 });
  }

  if (!adminEmail) {
    return NextResponse.json(
      { error: '이메일 또는 비밀번호가 올바르지 않습니다.' },
      { status: 401 },
    );
  }

  await setAdminSession(request, adminEmail);
  return NextResponse.json({ ok: true, email: adminEmail }, { status: 200 });
}
