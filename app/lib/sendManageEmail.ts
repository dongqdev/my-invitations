import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * 청첩장 소유자에게 "관리(수정) 안내" 메일을 보낸다 — 생성 완료 시, 그리고 관리코드
 * 재발급 시. 포함 내용: (1) 완성된 청첩장 링크 (2) 원클릭 수정 링크(/edit/<토큰>)
 * (3) 수동 수정용 슬러그 + 관리코드. 관리코드/토큰 평문은 이 메일과 확정 화면에만 나온다.
 *
 * `sendInvitationEmail.ts`와 같은 Resend HTTP API·best-effort 패턴(실패해도 throw 안 함).
 */

export interface ManageEmailInput {
  to: string;
  groomName: string;
  brideName: string;
  slug: string;
  /** 완성된 청첩장 공개 URL(`/i/<slug>`). */
  invitationUrl: string;
  /** 원클릭 수정 링크(`/edit/<token>`). */
  editUrl: string;
  /** 수동 수정 입력용 관리코드(평문). */
  manageCode: string;
  /** 재발급 메일이면 true — 문구를 "재발급"으로 바꾼다. */
  reissued?: boolean;
}

export async function sendManageEmail(
  input: ManageEmailInput,
): Promise<{ sent: boolean; reason?: string }> {
  const { env } = getCloudflareContext();
  const apiKey = env.RESEND_API_KEY;
  const from = env.MAIL_FROM;
  if (!apiKey || !from)
    return { sent: false, reason: 'RESEND_API_KEY / MAIL_FROM 설정이 없습니다.' };

  const subject = input.reissued
    ? `[재발급] ${input.groomName} ❤️ ${input.brideName} 청첩장 수정 코드`
    : `${input.groomName} ❤️ ${input.brideName} 청첩장 수정 안내 (중요: 보관해주세요)`;

  const text = [
    `${input.groomName}님 · ${input.brideName}님의 모바일 청첩장 ${input.reissued ? '수정 코드가 재발급되었어요' : '이 완성됐어요'}.`,
    '',
    `▣ 청첩장 링크: ${input.invitationUrl}`,
    '',
    '────────────────────',
    '청첩장을 나중에 수정하려면 아래 둘 중 편한 방법을 쓰세요.',
    '',
    `1) 원클릭 수정 링크(이 링크만 열면 바로 수정 가능):`,
    `   ${input.editUrl}`,
    '',
    `2) 수동 입력 (수정 페이지에서 아래를 입력):`,
    `   - 청첩장 주소(슬러그): ${input.slug}`,
    `   - 관리 코드: ${input.manageCode}`,
    '',
    '※ 이 코드/링크는 본인만 알 수 있게 보관하세요. 분실하면 수정 페이지에서 재발급할 수 있어요.',
    input.reissued ? '※ 재발급했으므로 이전에 받은 코드/링크는 더 이상 사용할 수 없어요.' : '',
  ]
    .filter((line) => line !== '')
    .join('\n');

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: input.to, subject, text }),
    });
    if (!resp.ok) {
      const body = await resp.text();
      return { sent: false, reason: `Resend HTTP ${resp.status} ${body.slice(0, 200)}` };
    }
    return { sent: true };
  } catch (error) {
    console.error('관리 안내 이메일 발송 실패', error);
    return { sent: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

/** 이메일 인증 코드를 보낸다 — 생성 진입 스팸 차단 게이트용. */
export async function sendEmailVerificationCode(
  to: string,
  code: string,
): Promise<{ sent: boolean; reason?: string }> {
  const { env } = getCloudflareContext();
  const apiKey = env.RESEND_API_KEY;
  const from = env.MAIL_FROM;
  if (!apiKey || !from)
    return { sent: false, reason: 'RESEND_API_KEY / MAIL_FROM 설정이 없습니다.' };

  const subject = '모바일 청첩장 이메일 인증 코드';
  const text = [
    '모바일 청첩장 만들기를 시작하기 위한 인증 코드예요.',
    '',
    `인증 코드: ${code}`,
    '',
    '이 코드는 10분 동안만 유효해요. 본인이 요청하지 않았다면 이 메일을 무시하세요.',
  ].join('\n');

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject, text }),
    });
    if (!resp.ok) {
      const body = await resp.text();
      return { sent: false, reason: `Resend HTTP ${resp.status} ${body.slice(0, 200)}` };
    }
    return { sent: true };
  } catch (error) {
    console.error('인증 코드 이메일 발송 실패', error);
    return { sent: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
