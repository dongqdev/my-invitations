import { NextResponse } from 'next/server';
import { getOwner, regenerateCredentials } from '@/lib/invitationOwnerStore';
import { loadInviteConfig } from '@/lib/nerdkim/inviteConfig';
import { sendManageEmail } from '@/lib/sendManageEmail';

/**
 * POST /api/edit/resend  { slug }
 *
 * 관리코드 분실 대비 — 해당 청첩장의 소유 이메일로 관리코드/수정토큰을 "재발급"해서 보낸다.
 * 재발급하면 이전 코드/토큰은 무효가 된다. 코드는 응답에 노출하지 않고 오직 소유 이메일로만
 * 전달한다(요청자가 소유 이메일을 몰라도 코드가 새지 않음). 응답은 slug 존재 여부와 무관하게
 * 동일하게 돌려줘 존재 여부를 흘리지 않는다.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { slug?: unknown } | null;
  const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
  if (!slug) {
    return NextResponse.json({ error: '슬러그를 입력해주세요.' }, { status: 400 });
  }

  // 존재 여부/소유 이메일을 응답으로 흘리지 않기 위해, 성공/실패 상관없이 동일 메시지를 돌려준다.
  const genericOk = NextResponse.json(
    { ok: true, message: '소유자 이메일로 관리 코드를 보냈어요. 메일함을 확인해주세요.' },
    { status: 200 },
  );

  try {
    const owner = await getOwner(slug);
    if (!owner) return genericOk;

    const issued = await regenerateCredentials(slug);
    if (!issued) return genericOk;

    const config = await loadInviteConfig(slug);
    const siteBaseUrl = process.env.MY_INVITATIONS_API_BASE_URL || 'http://localhost:3000';
    await sendManageEmail({
      to: owner.ownerEmail,
      groomName: config?.groomName ?? '',
      brideName: config?.brideName ?? '',
      slug,
      invitationUrl: `${siteBaseUrl}/i/${slug}`,
      editUrl: `${siteBaseUrl}/edit/${issued.editToken}`,
      manageCode: issued.manageCode,
      reissued: true,
    });
  } catch (error) {
    console.error('관리코드 재발급 실패', error);
    // 내부 오류도 동일 메시지로(정보 노출 방지). 로그로만 추적.
  }

  return genericOk;
}
