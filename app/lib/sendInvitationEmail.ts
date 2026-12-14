import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * 확정된 청첩장 링크를 이메일로 보낸다 — 사용자 요청(2026-08-23).
 *
 * (CF 이관) nodemailer(SMTP, Workers 불가) 대신 Resend HTTP API로 전송한다. 키는
 * 공통 env의 `RESEND_API_KEY`(시크릿), 발신 주소는 `MAIL_FROM`(= noreply@dongqdev.com,
 * dongqdev.com Resend 검증 도메인). 발송 실패가 확정(저장) 자체를 막지 않도록 best-effort
 * — 예외를 던지지 않고 결과만 반환한다. 서버 전용 모듈.
 */

export interface InvitationEmailInput {
  to: string;
  groomName: string;
  brideName: string;
  /** 슬러그별 실제 배포 URL(테마별). main.html이 없어도 되도록 index만 필수로 받는다. */
  indexUrl: string;
  themeUrls: { main: string; developer: string; terminal: string };
}

/** 실패해도 예외를 던지지 않는다 — 호출자가 별도 try/catch 없이 결과만 확인하면 된다. */
export async function sendInvitationEmail(
  input: InvitationEmailInput,
): Promise<{ sent: boolean; reason?: string }> {
  const { env } = getCloudflareContext();
  const apiKey = env.RESEND_API_KEY;
  const from = env.MAIL_FROM;
  if (!apiKey || !from)
    return { sent: false, reason: 'RESEND_API_KEY / MAIL_FROM 설정이 없습니다.' };

  const subject = `${input.groomName} ❤️ ${input.brideName} 모바일 청첩장 링크`;
  const text = [
    `${input.groomName}님 · ${input.brideName}님의 모바일 청첩장이 완성됐어요.`,
    '',
    `기본 링크: ${input.indexUrl}`,
    '',
    '다른 디자인으로도 볼 수 있어요:',
    `- 메인: ${input.themeUrls.main}`,
    `- 개발자: ${input.themeUrls.developer}`,
    `- 터미널: ${input.themeUrls.terminal}`,
    '',
    '오프라인으로 저장하고 싶으시면, 링크를 열어 브라우저에서 Ctrl+S(맥은 Cmd+S)로 저장하시면 됩니다.',
  ].join('\n');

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
    console.error('청첩장 이메일 발송 실패', error);
    return { sent: false, reason: error instanceof Error ? error.message : String(error) };
  }
}
