import { NextResponse } from 'next/server';
import { readAdminSession } from '@/lib/sessionCookies';
import { setInvitationExpiresAt } from '@/lib/invitationMeta';
import { deleteInvitation } from '@/lib/deleteInvitation';
import { inviteConfigExists } from '@/lib/nerdkim/inviteConfig';

/**
 * 운영자 전용 단건 조작:
 *   PATCH  { expiresAt: number | null }  — 만료예정일 지정/연장/해제(null=폴백).
 *   DELETE                               — 청첩장 1건 즉시 삭제(D1 5테이블 + R2).
 *
 * 둘 다 관리자 세션(mi_admin)이 있어야 하며, 없으면 401.
 */

function badSlug(slug: string): boolean {
  return !slug || slug.includes('/') || slug.includes('\\') || slug.includes('..');
}

export async function PATCH(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!(await readAdminSession())) {
    return NextResponse.json({ error: '관리자 인증이 필요합니다.' }, { status: 401 });
  }
  const { slug } = await params;
  if (badSlug(slug)) {
    return NextResponse.json({ error: '유효하지 않은 슬러그입니다.' }, { status: 400 });
  }

  const body = (await request.json().catch(() => null)) as { expiresAt?: unknown } | null;
  if (!body || !('expiresAt' in body)) {
    return NextResponse.json({ error: 'expiresAt 값이 필요합니다.' }, { status: 400 });
  }
  const raw = body.expiresAt;
  let expiresAt: number | null;
  if (raw === null) {
    expiresAt = null;
  } else if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    expiresAt = Math.floor(raw);
  } else {
    return NextResponse.json(
      { error: 'expiresAt은 양의 숫자(epoch ms) 또는 null이어야 합니다.' },
      { status: 400 },
    );
  }

  if (!(await inviteConfigExists(slug))) {
    return NextResponse.json({ error: '청첩장을 찾을 수 없습니다.' }, { status: 404 });
  }

  try {
    await setInvitationExpiresAt(slug, expiresAt);
  } catch (error) {
    console.error('만료예정일 저장 실패', slug, error);
    return NextResponse.json({ error: '만료예정일을 저장하지 못했습니다.' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, slug, expiresAt }, { status: 200 });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  if (!(await readAdminSession())) {
    return NextResponse.json({ error: '관리자 인증이 필요합니다.' }, { status: 401 });
  }
  const { slug } = await params;
  if (badSlug(slug)) {
    return NextResponse.json({ error: '유효하지 않은 슬러그입니다.' }, { status: 400 });
  }

  try {
    const result = await deleteInvitation(slug);
    return NextResponse.json({ ok: true, ...result }, { status: 200 });
  } catch (error) {
    console.error('청첩장 삭제 실패', slug, error);
    return NextResponse.json({ error: '삭제 중 오류가 발생했습니다.' }, { status: 500 });
  }
}
