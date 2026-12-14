import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * invite(모바일 청첩장) 브랜드 메일 발송 — Resend HTTP API, best-effort(실패해도 throw 안 함).
 *
 * 메일 2종(인증 코드 / 관리 안내)을 "이메일 안전 HTML"로 보낸다:
 * - 테이블 기반 레이아웃 + 전부 인라인 CSS, max-width 600px (Gmail/네이버/아웃룩 호환).
 * - flexbox·외부 CSS·웹폰트 비의존, 시스템 폰트 폴백(모노스페이스는 코드/코드블록에만).
 * - 어두운 헤더(브랜드 악센트) + 밝은 본문(가독성 우선). 라이트 클라이언트에서도 잘 읽힌다.
 * - HTML과 함께 플레인텍스트 폴백을 항상 같이 보낸다(Resend `text`).
 */

// ---- 브랜드 토큰(랜딩의 터미널/개발자 톤을 메일 가독성에 맞게 보정) ----
const C = {
  outer: '#0b0e13', // 바깥 여백(다크)
  headerBg: '#0a0d12', // 헤더 밴드(다크)
  card: '#ffffff',
  ink: '#1b2129',
  inkSoft: '#5d6a78',
  inkFaint: '#8a95a1',
  border: '#e3e6ea',
  lime: '#a3e635', // 브랜드 악센트
  limeInk: '#16210d', // 라임 위 텍스트
  codeBg: '#f3f6ec', // 코드 강조 박스(옅은 라임)
  codeBorder: '#d9e8b8',
  codeInk: '#3f6212', // 코드 텍스트(짙은 녹색, 밝은 배경 대비 충분)
  link: '#2f6fb3',
};
const SANS =
  "'Apple SD Gothic Neo','Malgun Gothic',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace";

function esc(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 공통 메일 셸: 다크 헤더(브랜드) + 흰 본문 + 옅은 푸터. innerHtml은 본문 셀 내용. */
function shell(innerHtml: string, preheader: string): string {
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"></head>
<body style="margin:0;padding:0;background:${C.outer};">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${C.outer};">
<tr><td align="center" style="padding:24px 12px;">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:${C.card};border:1px solid ${C.border};border-radius:14px;overflow:hidden;">
    <tr><td style="background:${C.headerBg};padding:20px 28px;">
      <span style="font-family:${MONO};font-size:16px;font-weight:700;color:#e6edf3;letter-spacing:-0.02em;"><span style="color:${C.lime};">~/</span>invite.dongqdev</span>
    </td></tr>
    <tr><td style="padding:34px 28px 30px;font-family:${SANS};color:${C.ink};">${innerHtml}</td></tr>
    <tr><td style="padding:18px 28px;background:#f6f7f9;border-top:1px solid #eef0f3;font-family:${SANS};color:${C.inkFaint};font-size:12px;line-height:1.6;">
      개발자를 위한 모바일 청첩장 · invite.dongqdev.com<br>본인이 요청하지 않았다면 이 메일을 무시하셔도 됩니다.
    </td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

async function sendViaResend(
  to: string,
  subject: string,
  html: string,
  text: string,
): Promise<{ sent: boolean; reason?: string }> {
  const { env } = getCloudflareContext();
  const apiKey = env.RESEND_API_KEY;
  const from = env.MAIL_FROM;
  if (!apiKey || !from)
    return { sent: false, reason: 'RESEND_API_KEY / MAIL_FROM 설정이 없습니다.' };
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to, subject, html, text }),
    });
    if (!resp.ok) {
      const body = await resp.text();
      return { sent: false, reason: `Resend HTTP ${resp.status} ${body.slice(0, 200)}` };
    }
    return { sent: true };
  } catch (error) {
    console.error('이메일 발송 실패', error);
    return { sent: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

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

/** 관리 안내 메일의 {subject, html, text}를 만든다(발송과 분리 — 미리보기/테스트에 재사용). */
export function buildManageEmail(input: ManageEmailInput): {
  subject: string;
  html: string;
  text: string;
} {
  const couple = `${esc(input.groomName)} ❤️ ${esc(input.brideName)}`;
  const subject = input.reissued
    ? `[재발급] ${input.groomName} ❤️ ${input.brideName} 청첩장 수정 코드`
    : `${input.groomName} ❤️ ${input.brideName} 청첩장 수정 안내 (중요: 보관해주세요)`;

  const lead = input.reissued
    ? `${couple}님 청첩장의 수정 코드가 재발급되었어요. 이전에 받은 코드·링크는 더 이상 사용할 수 없습니다.`
    : `${couple}님의 모바일 청첩장이 완성됐어요. 아래 방법으로 언제든 다시 수정할 수 있습니다.`;

  const inner = `
    <h1 style="margin:0 0 10px;font-size:21px;font-weight:700;letter-spacing:-0.02em;color:${C.ink};">청첩장 수정 안내</h1>
    <p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:${C.inkSoft};">${lead}</p>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px;">
      <tr><td style="border:1px solid ${C.border};border-radius:10px;padding:14px 16px;font-family:${SANS};font-size:13px;color:${C.inkSoft};">
        완성된 청첩장:<br><a href="${esc(input.invitationUrl)}" style="color:${C.link};word-break:break-all;">${esc(input.invitationUrl)}</a>
      </td></tr>
    </table>

    <p style="margin:0 0 10px;font-size:14px;font-weight:700;color:${C.ink};">1) 원클릭 수정 링크</p>
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 10px;">
      <tr><td bgcolor="${C.lime}" style="border-radius:10px;">
        <a href="${esc(input.editUrl)}" style="display:inline-block;padding:14px 30px;font-family:${MONO};font-size:14px;font-weight:700;color:${C.limeInk};text-decoration:none;border-radius:10px;">$ 청첩장 수정하기 →</a>
      </td></tr>
    </table>
    <p style="margin:0 0 24px;font-size:12px;line-height:1.6;color:${C.inkFaint};">버튼이 열리지 않으면 이 주소를 복사해 여세요:<br><a href="${esc(input.editUrl)}" style="color:${C.link};word-break:break-all;">${esc(input.editUrl)}</a></p>

    <p style="margin:0 0 10px;font-size:14px;font-weight:700;color:${C.ink};">2) 수동 입력 (수정 페이지에서)</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
      <tr><td style="padding:0 0 8px;font-family:${SANS};font-size:12px;color:${C.inkFaint};">청첩장 주소(슬러그)</td></tr>
      <tr><td style="background:${C.codeBg};border:1px solid ${C.codeBorder};border-radius:8px;padding:12px 14px;font-family:${MONO};font-size:14px;color:${C.codeInk};word-break:break-all;">${esc(input.slug)}</td></tr>
      <tr><td style="padding:14px 0 8px;font-family:${SANS};font-size:12px;color:${C.inkFaint};">관리 코드</td></tr>
      <tr><td style="background:${C.codeBg};border:1px solid ${C.codeBorder};border-radius:8px;padding:12px 14px;font-family:${MONO};font-size:20px;font-weight:700;letter-spacing:3px;color:${C.codeInk};">${esc(input.manageCode)}</td></tr>
    </table>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
      <tr><td style="background:#f6f7f9;border:1px solid ${C.border};border-radius:10px;padding:16px 18px;font-family:${SANS};">
        <p style="margin:0 0 10px;font-size:13px;font-weight:700;color:${C.ink};">수정 · 삭제</p>
        <p style="margin:0 0 14px;font-size:13px;line-height:1.7;color:${C.inkSoft};">위 링크(또는 수정 페이지)로 들어가면 수정 화면 맨 아래에서 <b style="color:${C.ink};">취소 · 삭제 · 수정완료</b>를 고를 수 있어요. 삭제하면 공유 링크도 바로 닫히고 되돌릴 수 없으니 신중히 눌러주세요.</p>
        <p style="margin:0 0 10px;font-size:13px;font-weight:700;color:${C.ink};">자동 삭제 안내</p>
        <p style="margin:0 0 14px;font-size:13px;line-height:1.7;color:${C.inkSoft};">결혼식 <b style="color:${C.ink};">3일 뒤</b>에는 이 청첩장이 자동으로 삭제돼요(개인정보 보호를 위해섭니다).</p>
        <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:${C.ink};">오래 보관하고 싶다면</p>
        <p style="margin:0;font-size:13px;line-height:1.7;color:${C.inkSoft};">청첩장 화면을 열고 크롬에서 <b style="color:${C.ink};">Ctrl+S</b>(맥은 <b style="color:${C.ink};">Cmd+S</b>)를 누르면 페이지를 파일로 저장해 둘 수 있어요.</p>
      </td></tr>
    </table>

    <p style="margin:0;font-size:12px;line-height:1.7;color:${C.inkFaint};">※ 이 코드와 링크는 본인만 알 수 있게 보관하세요. 분실하면 수정 페이지에서 소유자 이메일로 재발급할 수 있어요.${input.reissued ? ' 이번 재발급으로 이전 코드·링크는 모두 무효가 되었습니다.' : ''}</p>`;

  const text = [
    `${input.groomName}님 · ${input.brideName}님의 모바일 청첩장 ${input.reissued ? '수정 코드가 재발급되었어요' : '이 완성됐어요'}.`,
    '',
    `▣ 청첩장 링크: ${input.invitationUrl}`,
    '',
    '────────────────────',
    '청첩장을 나중에 수정하려면 아래 둘 중 편한 방법을 쓰세요.',
    '',
    '1) 원클릭 수정 링크(이 링크만 열면 바로 수정 가능):',
    `   ${input.editUrl}`,
    '',
    '2) 수동 입력 (수정 페이지에서 아래를 입력):',
    `   - 청첩장 주소(슬러그): ${input.slug}`,
    `   - 관리 코드: ${input.manageCode}`,
    '',
    '────────────────────',
    '[수정 · 삭제] 수정 화면 맨 아래에서 취소 · 삭제 · 수정완료를 고를 수 있어요.',
    '           삭제하면 공유 링크도 바로 닫히고 되돌릴 수 없어요.',
    '[자동 삭제] 결혼식 3일 뒤에는 이 청첩장이 자동으로 삭제돼요.',
    '[오래 보관] 청첩장 화면에서 크롬 Ctrl+S(맥 Cmd+S)로 페이지를 저장해 둘 수 있어요.',
    '',
    '※ 이 코드/링크는 본인만 알 수 있게 보관하세요. 분실하면 수정 페이지에서 재발급할 수 있어요.',
    input.reissued ? '※ 재발급했으므로 이전에 받은 코드/링크는 더 이상 사용할 수 없어요.' : '',
  ]
    .filter((line) => line !== '')
    .join('\n');

  return { subject, html: shell(inner, '청첩장 수정 코드와 원클릭 수정 링크 안내'), text };
}

export async function sendManageEmail(
  input: ManageEmailInput,
): Promise<{ sent: boolean; reason?: string }> {
  const { subject, html, text } = buildManageEmail(input);
  return sendViaResend(input.to, subject, html, text);
}

/** 인증 코드 메일의 {subject, html, text}를 만든다(발송과 분리). */
export function buildVerificationEmail(code: string): {
  subject: string;
  html: string;
  text: string;
} {
  const subject = '모바일 청첩장 이메일 인증 코드';

  const inner = `
    <h1 style="margin:0 0 10px;font-size:21px;font-weight:700;letter-spacing:-0.02em;color:${C.ink};">이메일 인증 코드</h1>
    <p style="margin:0 0 24px;font-size:14px;line-height:1.7;color:${C.inkSoft};">모바일 청첩장 만들기를 시작하려면 아래 인증 코드를 입력해주세요.</p>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
      <tr><td align="center" style="background:${C.codeBg};border:1px solid ${C.codeBorder};border-radius:12px;padding:26px 16px;">
        <div style="font-family:${MONO};font-size:40px;line-height:1;font-weight:700;letter-spacing:12px;color:${C.codeInk};">${esc(code)}</div>
      </td></tr>
    </table>

    <p style="margin:0;font-size:13px;line-height:1.7;color:${C.inkFaint};">이 코드는 <b style="color:${C.inkSoft};">10분</b> 동안만 유효해요. 본인이 요청하지 않았다면 이 메일을 무시하세요.</p>`;

  const text = [
    '모바일 청첩장 만들기를 시작하기 위한 인증 코드예요.',
    '',
    `인증 코드: ${code}`,
    '',
    '이 코드는 10분 동안만 유효해요. 본인이 요청하지 않았다면 이 메일을 무시하세요.',
  ].join('\n');

  return { subject, html: shell(inner, `인증 코드: ${code} (10분 유효)`), text };
}

/** 이메일 인증 코드를 보낸다 — 생성 진입 스팸 차단 게이트용. */
export async function sendEmailVerificationCode(
  to: string,
  code: string,
): Promise<{ sent: boolean; reason?: string }> {
  const { subject, html, text } = buildVerificationEmail(code);
  return sendViaResend(to, subject, html, text);
}
