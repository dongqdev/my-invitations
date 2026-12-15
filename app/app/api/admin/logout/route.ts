import { NextResponse } from 'next/server';
import { clearAdminSession } from '@/lib/sessionCookies';

/** POST /api/admin/logout — 관리자 세션 쿠키를 만료시킨다. */
export async function POST() {
  await clearAdminSession();
  return NextResponse.json({ ok: true }, { status: 200 });
}
