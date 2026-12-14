import { NextResponse } from 'next/server';
import { readEditSession } from '@/lib/sessionCookies';
import { loadInviteConfig } from '@/lib/nerdkim/inviteConfig';
import { getAccounts } from '@/lib/accountStore';
import { getContacts } from '@/lib/contactStore';

/**
 * GET /api/edit/data
 *
 * 수정 폼이 기존 데이터를 불러와 폼을 채우기 위해 호출한다. 수정 세션(`mi_edit`)이 있어야
 * 하며, 그 세션의 slug에 해당하는 청첩장 config + 계좌 + 연락처를 돌려준다. 계좌/연락처는
 * 수정 세션(소유 증명)이 있을 때만 내려주므로 공개 노출이 아니다.
 */
export async function GET() {
  const session = await readEditSession();
  if (!session) {
    return NextResponse.json({ error: '수정 세션이 없습니다.' }, { status: 401 });
  }

  const config = await loadInviteConfig(session.slug);
  if (!config) {
    return NextResponse.json({ error: '청첩장을 찾을 수 없습니다.' }, { status: 404 });
  }

  const [accounts, contacts] = await Promise.all([
    getAccounts(session.slug),
    getContacts(session.slug),
  ]);

  return NextResponse.json(
    { slug: session.slug, config, accounts: accounts ?? {}, contacts: contacts ?? {} },
    { status: 200 },
  );
}
