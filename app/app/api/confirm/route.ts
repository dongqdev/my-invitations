import { NextResponse } from 'next/server';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { WeddingAccounts } from '@/lib/accountTypes';
import { saveAccounts } from '@/lib/accountStore';
import type { WeddingContacts } from '@/lib/contactTypes';
import { saveContacts } from '@/lib/contactStore';
import { resolveInvitationSlug } from '@/lib/slug';
import type { InviteConfig } from '@/lib/nerdkim/inviteConfig';
import { saveInviteConfig } from '@/lib/nerdkim/inviteConfig';
import { saveInvitationMeta } from '@/lib/invitationMeta';
import { sendInvitationEmail } from '@/lib/sendInvitationEmail';
import { clearGateSession, readEditSession, readGateSession } from '@/lib/sessionCookies';
import { issueOwnerCredentials } from '@/lib/invitationOwnerStore';
import { sendManageEmail } from '@/lib/sendManageEmail';
import { loadInviteConfig } from '@/lib/nerdkim/inviteConfig';

/**
 * 미리보기 화면의 '확정' 버튼이 호출하는 지점.
 *
 * 흐름: 요청 바디 검증 → 슬러그 확정(`resolveInvitationSlug`) → 계좌/연락처/청첩장
 * 데이터를 전부 서버 로컬에 저장(`saveAccounts`/`saveContacts`/`saveInviteConfig`).
 * 셋 다 같은 저장소 패턴이라 git에는 전혀 안 들어간다 — 계좌/연락처만 git 밖에
 * 두던 것을 청첩장 데이터까지 통일했다(git에는 코드만 남는다). `/i/<slug>`가 이
 * 데이터를 요청마다 읽어 서버 렌더링하므로, 여기서는 완성 HTML을 만들지 않는다.
 */

interface ConfirmRequestBody {
  title?: unknown;
  content?: unknown;
  groomName?: unknown;
  brideName?: unknown;
  weddingDateTime?: unknown;
  mainImageUrl?: unknown;
  galleryImageUrls?: unknown;
  groomFatherName?: unknown;
  groomMotherName?: unknown;
  brideFatherName?: unknown;
  brideMotherName?: unknown;
  venueName?: unknown;
  venueHall?: unknown;
  venueAddress?: unknown;
  venueFloor?: unknown;
  venueSubway?: unknown;
  venueLat?: unknown;
  venueLng?: unknown;
  venueMapZoom?: unknown;
  infoSubway?: unknown;
  infoBus?: unknown;
  infoParking?: unknown;
  infoMeal?: unknown;
  /** 확정되면 링크를 받을 이메일. 선택 — 없으면 발송 안 함. */
  email?: unknown;
  /** 신랑/신부 본인 + 신랑측/신부측 부모님 계좌(최대 6그룹). 전부 선택 — 채워진 그룹만 온다. */
  accounts?: unknown;
  /** 신랑/신부 본인 + 신랑측/신부측 부모님 연락처(최대 6명). 전부 선택. */
  contacts?: unknown;
}

interface ValidatedConfirmData {
  title: string;
  content: string;
  groomName: string;
  brideName: string;
  weddingDateTime: string;
  mainImageUrl: string;
  galleryImageUrls: string[];
  groomFatherName: string;
  groomMotherName: string;
  brideFatherName: string;
  brideMotherName: string;
  venueName: string;
  venueHall: string;
  venueAddress: string;
  venueFloor: string;
  venueSubway: string;
  venueLat: number;
  venueLng: number;
  venueMapZoom: number;
  infoSubway: string;
  infoBus: string;
  infoParking: string;
  infoMeal: string;
  /** 형식 검증만 하고 존재 여부 확인은 안 한다 — 발송 실패는 confirm 자체를 막지 않는다. */
  email: string;
  accounts: WeddingAccounts;
  contacts: WeddingContacts;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * 메일 발송은 best-effort이지만 "발사 후 망각"(`void send(...)`)으로 두면
 * Cloudflare Workers 런타임이 응답을 돌려준 직후 요청 컨텍스트를 종료하면서
 * 아직 끝나지 않은 Resend fetch를 취소해버린다 — 완료(관리안내) 메일이 조용히
 * 누락되는 원인이었다. `ctx.waitUntil()`로 등록해 응답 지연 없이 발송 완료까지
 * 요청 수명을 늘린다. 결과(sent/reason)는 로깅해 `wrangler tail`로 추적 가능하게 한다.
 * ctx를 얻을 수 없는 환경(로컬 테스트 등)에서는 그냥 떠 있는 프로미스로 둔다.
 */
function deliverEmail(label: string, task: Promise<{ sent: boolean; reason?: string }>): void {
  const tracked = task
    .then((result) => {
      if (result.sent) console.log(`${label} 발송 성공`);
      else console.error(`${label} 발송 실패`, result.reason);
    })
    .catch((error) => console.error(`${label} 발송 예외`, error));
  try {
    getCloudflareContext().ctx.waitUntil(tracked);
  } catch {
    void tracked;
  }
}

function toStr(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function toNum(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function isBankAccountInfo(
  value: unknown,
): value is { bank: string; holder: string; accountNumber: string } {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    isNonEmptyString(record.bank) &&
    isNonEmptyString(record.holder) &&
    isNonEmptyString(record.accountNumber)
  );
}

/**
 * 요청 바디를 검증한다. 필수 항목(대표 이미지/제목/내용/예식일시/신랑·신부 성함)이
 * 하나라도 빠지면 `null`을 반환해 400으로 응답한다 — 이 검증은
 * `app/create/validation.ts`의 `validateRequiredFields`와 같은 필수 항목 집합을
 * 서버에서 한 번 더 확인하는 것이다(클라이언트 검증은 우회될 수 있으므로).
 */
function validateBody(body: ConfirmRequestBody): ValidatedConfirmData | null {
  if (
    !isNonEmptyString(body.title) ||
    !isNonEmptyString(body.content) ||
    !isNonEmptyString(body.groomName) ||
    !isNonEmptyString(body.brideName) ||
    !isNonEmptyString(body.weddingDateTime) ||
    !isNonEmptyString(body.mainImageUrl) ||
    !isNonEmptyString(body.venueName) ||
    !isNonEmptyString(body.venueAddress)
  ) {
    return null;
  }

  const galleryImageUrls = isStringArray(body.galleryImageUrls) ? body.galleryImageUrls : [];

  const accounts: WeddingAccounts = {};
  if (body.accounts && typeof body.accounts === 'object') {
    const rawAccounts = body.accounts as Record<string, unknown>;
    (
      ['groom', 'bride', 'groomFather', 'groomMother', 'brideFather', 'brideMother'] as const
    ).forEach((key) => {
      const candidate = rawAccounts[key];
      if (isBankAccountInfo(candidate)) accounts[key] = candidate;
    });
  }

  const contacts: WeddingContacts = {};
  if (body.contacts && typeof body.contacts === 'object') {
    const rawContacts = body.contacts as Record<string, unknown>;
    (
      ['groom', 'bride', 'groomFather', 'groomMother', 'brideFather', 'brideMother'] as const
    ).forEach((key) => {
      const candidate = rawContacts[key];
      if (isNonEmptyString(candidate)) contacts[key] = candidate;
    });
  }

  return {
    title: body.title,
    content: body.content,
    groomName: body.groomName,
    brideName: body.brideName,
    weddingDateTime: body.weddingDateTime,
    mainImageUrl: body.mainImageUrl,
    galleryImageUrls,
    groomFatherName: typeof body.groomFatherName === 'string' ? body.groomFatherName : '',
    groomMotherName: typeof body.groomMotherName === 'string' ? body.groomMotherName : '',
    brideFatherName: typeof body.brideFatherName === 'string' ? body.brideFatherName : '',
    brideMotherName: typeof body.brideMotherName === 'string' ? body.brideMotherName : '',
    venueName: body.venueName,
    venueHall: toStr(body.venueHall),
    venueAddress: body.venueAddress,
    venueFloor: toStr(body.venueFloor),
    venueSubway: toStr(body.venueSubway),
    venueLat: toNum(body.venueLat),
    venueLng: toNum(body.venueLng),
    venueMapZoom: toNum(body.venueMapZoom),
    email:
      typeof body.email === 'string' && EMAIL_PATTERN.test(body.email.trim())
        ? body.email.trim()
        : '',
    infoSubway: toStr(body.infoSubway),
    infoBus: toStr(body.infoBus),
    infoParking: toStr(body.infoParking),
    infoMeal: toStr(body.infoMeal),
    accounts,
    contacts,
  };
}

export async function POST(request: Request) {
  // 수정 세션(`mi_edit`)이 있으면 그 slug를 덮어쓰는 "수정" 흐름이다. 없으면 새로 생성.
  // 인가: 수정은 관리코드/토큰으로 소유를 이미 증명한 mi_edit 세션으로 충분하고, 생성은
  // 이메일 인증(mi_gate) 세션이 필요하다(스팸 차단 + 소유자 식별).
  const editSession = await readEditSession();
  const isEdit = editSession !== null;
  const gateEmail = await readGateSession();
  if (!isEdit && !gateEmail) {
    return NextResponse.json(
      { error: '이메일 인증이 필요합니다. 인증 후 다시 시도해주세요.' },
      { status: 401 },
    );
  }

  const rawBody = (await request.json().catch(() => null)) as ConfirmRequestBody | null;
  if (!rawBody) {
    return NextResponse.json({ error: '요청 본문을 읽을 수 없습니다.' }, { status: 400 });
  }

  const data = validateBody(rawBody);
  if (!data) {
    return NextResponse.json(
      { error: '필수 항목(대표 이미지, 제목, 내용, 예식 일시, 신랑/신부 성함)이 누락되었습니다.' },
      { status: 400 },
    );
  }

  let slug: string;
  if (isEdit) {
    slug = editSession!.slug;
    // 수정 대상이 실제로 존재하는지 확인(세션 탈취/삭제된 청첩장 방어).
    if (!(await loadInviteConfig(slug))) {
      return NextResponse.json({ error: '수정할 청첩장을 찾을 수 없습니다.' }, { status: 404 });
    }
  } else {
    try {
      slug = await resolveInvitationSlug(data.groomName, data.brideName);
    } catch (error) {
      console.error('슬러그 생성 실패', error);
      return NextResponse.json({ error: '슬러그를 생성할 수 없습니다.' }, { status: 400 });
    }
  }

  // 수정 모드에서는 비워진 계좌/연락처도 그대로 반영(제거)해야 하므로 항상 덮어쓴다.
  // 생성 모드에서는 기존 동작대로 채워진 것만 저장한다.
  if (isEdit || Object.keys(data.accounts).length > 0) {
    await saveAccounts(slug, data.accounts);
  }

  if (isEdit || Object.keys(data.contacts).length > 0) {
    await saveContacts(slug, data.contacts);
  }

  // 완성 HTML을 만들어 커밋하지 않는다 — 이 데이터 하나가 청첩장의 유일한
  // 소스이고, `/i/<slug>`가 요청마다 이걸 읽어 렌더링한다.
  const config: InviteConfig = {
    title: data.title,
    content: data.content,
    groomName: data.groomName,
    brideName: data.brideName,
    weddingDateTime: data.weddingDateTime,
    mainImageUrl: data.mainImageUrl,
    galleryImageUrls: data.galleryImageUrls,
    groomFatherName: data.groomFatherName,
    groomMotherName: data.groomMotherName,
    brideFatherName: data.brideFatherName,
    brideMotherName: data.brideMotherName,
    venueName: data.venueName,
    venueHall: data.venueHall,
    venueAddress: data.venueAddress,
    venueFloor: data.venueFloor,
    venueSubway: data.venueSubway,
    venueLat: data.venueLat,
    venueLng: data.venueLng,
    venueMapZoom: data.venueMapZoom,
    infoSubway: data.infoSubway,
    infoBus: data.infoBus,
    infoParking: data.infoParking,
    infoMeal: data.infoMeal,
  };

  try {
    await saveInviteConfig(slug, config);
  } catch (error) {
    console.error('청첩장 데이터 저장 실패', error);
    return NextResponse.json(
      { error: '청첩장 데이터를 저장하는 중 오류가 발생했습니다.' },
      { status: 500 },
    );
  }

  // 자동삭제 스케줄러가 참고할 예식일시(+이메일)를 남긴다. 실패해도 확정
  // 자체는 이미 끝났으므로 응답을 막지 않는다 — best-effort.
  try {
    await saveInvitationMeta(slug, {
      weddingDateTime: data.weddingDateTime,
      email: data.email || undefined,
    });
  } catch (error) {
    console.error('청첩장 메타(예식일시/이메일) 저장 실패', error);
  }

  // harness-a04q.4.2부터 청첩장은 GitHub Pages 정적 파일이 아니라 이 앱 자신이
  // `/i/<slug>`(harness-a04q.1~.3)로 서버 렌더링한다 — MY_INVITATIONS_API_BASE_URL과
  // 같은 오리진(invite.dongq.dev)이므로 그대로 재사용한다(빈 값이면 상대 경로가
  // 되어 이메일 안에서는 못 여는 링크가 되므로, 개발 편의용 fallback만 붙인다).
  const siteBaseUrl = process.env.MY_INVITATIONS_API_BASE_URL || 'http://localhost:3000';
  const invitationUrl = `${siteBaseUrl}/i/${slug}`;

  // 수정 모드: 소유권/관리코드는 그대로 두고(재발급 안 함), 데이터만 덮어썼다. 선택
  // 알림 이메일만 기존대로 처리하고 끝낸다.
  if (isEdit) {
    if (data.email) {
      deliverEmail(
        '수정 알림 청첩장 이메일',
        sendInvitationEmail({
          to: data.email,
          groomName: data.groomName,
          brideName: data.brideName,
          indexUrl: invitationUrl,
          themeUrls: {
            main: invitationUrl,
            developer: `${siteBaseUrl}/i/${slug}/developer`,
            terminal: `${siteBaseUrl}/i/${slug}/terminal`,
          },
        }),
      );
    }
    return NextResponse.json({ status: 'ok', slug, mode: 'edit' }, { status: 200 });
  }

  // gateEmail은 위 가드(!isEdit && !gateEmail → 401)로 여기선 반드시 존재한다.
  // TS 내로잉 겸 방어를 위해 한 번 더 확인한다.
  if (!gateEmail) {
    return NextResponse.json(
      { error: '이메일 인증이 필요합니다. 인증 후 다시 시도해주세요.' },
      { status: 401 },
    );
  }

  // 생성 모드: 소유권 기록 + 관리(수정)코드·원클릭 수정 토큰 발급(해시 저장, 평문은 1회 노출).
  let manageCode = '';
  let editToken = '';
  try {
    const issued = await issueOwnerCredentials(slug, gateEmail);
    manageCode = issued.manageCode;
    editToken = issued.editToken;
  } catch (error) {
    console.error('소유권/관리코드 발급 실패', error);
    return NextResponse.json(
      { error: '관리 코드를 발급하는 중 오류가 발생했습니다.' },
      { status: 500 },
    );
  }

  const editUrl = `${siteBaseUrl}/edit/${editToken}`;

  // 인증한 소유자 이메일로 "관리(수정) 안내"를 보낸다 — 청첩장 링크 + 원클릭 수정 링크 +
  // 수동용 슬러그/관리코드. best-effort(실패해도 확정은 끝났고 평문은 확정 화면에도 뜬다).
  deliverEmail(
    '관리 안내 이메일',
    sendManageEmail({
      to: gateEmail,
      groomName: data.groomName,
      brideName: data.brideName,
      slug,
      invitationUrl,
      editUrl,
      manageCode,
    }),
  );

  // 소유자 이메일과 다른 "알림 받을 이메일"을 따로 입력했으면 그쪽엔 공개 링크만 보낸다.
  if (data.email && data.email !== gateEmail) {
    deliverEmail(
      '알림용 청첩장 이메일',
      sendInvitationEmail({
        to: data.email,
        groomName: data.groomName,
        brideName: data.brideName,
        indexUrl: invitationUrl,
        themeUrls: {
          main: invitationUrl,
          developer: `${siteBaseUrl}/i/${slug}/developer`,
          terminal: `${siteBaseUrl}/i/${slug}/terminal`,
        },
      }),
    );
  }

  // 게이트 세션 1회 소비 — 생성이 성공했으므로 mi_gate 쿠키를 만료시킨다. 같은 이메일로
  // 여러 청첩장을 2시간 안에 연속 생성하지 못하게 재인증을 강제한다(수정 세션 mi_edit은
  // 별개라 영향 없음). 생성하지 않고 뒤로 나간 경우엔 여기 도달하지 않아 게이트가 유지된다.
  await clearGateSession();

  // 관리코드/수정토큰/수정URL 평문은 여기(확정 응답)서 단 한 번 노출된다 — 화면에서 보여주고
  // 다시 보여주지 않는다. 이후에는 해시만 남아 평문을 복원할 수 없다.
  return NextResponse.json(
    { status: 'ok', slug, mode: 'create', manageCode, editToken, editUrl },
    { status: 200 },
  );
}
