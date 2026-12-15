import { getCloudflareContext } from '@opennextjs/cloudflare';
import { generateEmailCode } from './authCrypto';

/**
 * 이메일 인증 코드 저장소(D1 `email_codes`) — 생성(/create) 진입 스팸 차단용.
 *
 * 규칙: 이메일당 최신 코드 1개(email PK 덮어쓰기), 유효 10분, 검증 시도 5회 제한,
 * 재발송 레이트리밋 60초. 코드 평문은 응답/로그에 절대 노출하지 않는다 — 오직
 * Resend 메일로만 전달한다.
 */

const CODE_TTL_MS = 10 * 60 * 1000; // 10분
const RESEND_COOLDOWN_MS = 60 * 1000; // 재발송 최소 간격 60초
const MAX_ATTEMPTS = 5; // 검증 시도 제한

function db(): D1Database {
  return getCloudflareContext().env.my_invitations;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

interface EmailCodeRow {
  email: string;
  code: string;
  expires_at: number;
  attempts: number;
  created_at: number;
}

export type RequestCodeResult =
  { ok: true; code: string } | { ok: false; reason: 'rate_limited'; retryAfterMs: number };

/**
 * 새 인증 코드를 발급해 저장한다(이메일당 1개로 덮어쓴다). 직전 발급 후 60초가
 * 지나지 않았으면 `rate_limited`를 돌려준다(코드 발송 금지). 성공 시 평문 코드를
 * 반환하지만 이 값은 호출자(route)가 메일로만 보내고 응답에는 넣지 않는다.
 */
export async function requestEmailCode(emailRaw: string): Promise<RequestCodeResult> {
  const email = normalizeEmail(emailRaw);
  const now = Date.now();

  const existing = await db()
    .prepare('SELECT created_at FROM email_codes WHERE email = ?1')
    .bind(email)
    .first<{ created_at: number }>();
  if (existing && now - existing.created_at < RESEND_COOLDOWN_MS) {
    return {
      ok: false,
      reason: 'rate_limited',
      retryAfterMs: RESEND_COOLDOWN_MS - (now - existing.created_at),
    };
  }

  const code = generateEmailCode();
  await db()
    .prepare(
      'INSERT INTO email_codes (email, code, expires_at, attempts, created_at) VALUES (?1, ?2, ?3, 0, ?4) ' +
        'ON CONFLICT(email) DO UPDATE SET code = ?2, expires_at = ?3, attempts = 0, created_at = ?4',
    )
    .bind(email, code, now + CODE_TTL_MS, now)
    .run();

  return { ok: true, code };
}

export type VerifyCodeResult =
  { ok: true } | { ok: false; reason: 'not_found' | 'expired' | 'too_many_attempts' | 'mismatch' };

/**
 * 이메일+코드를 검증한다. 성공 시 그 코드를 소비(삭제)해 재사용을 막는다. 실패 시
 * 시도 횟수를 늘리고, 5회를 넘으면 `too_many_attempts`로 잠근다(새 코드 요청 필요).
 */
export async function verifyEmailCode(
  emailRaw: string,
  codeRaw: string,
): Promise<VerifyCodeResult> {
  const email = normalizeEmail(emailRaw);
  const code = codeRaw.trim();
  const now = Date.now();

  const row = await db()
    .prepare(
      'SELECT email, code, expires_at, attempts, created_at FROM email_codes WHERE email = ?1',
    )
    .bind(email)
    .first<EmailCodeRow>();

  if (!row) return { ok: false, reason: 'not_found' };
  if (row.expires_at < now) {
    await db().prepare('DELETE FROM email_codes WHERE email = ?1').bind(email).run();
    return { ok: false, reason: 'expired' };
  }
  if (row.attempts >= MAX_ATTEMPTS) return { ok: false, reason: 'too_many_attempts' };

  if (row.code !== code) {
    await db()
      .prepare('UPDATE email_codes SET attempts = attempts + 1 WHERE email = ?1')
      .bind(email)
      .run();
    return { ok: false, reason: 'mismatch' };
  }

  // 성공 — 일회성이므로 즉시 소비한다.
  await db().prepare('DELETE FROM email_codes WHERE email = ?1').bind(email).run();
  return { ok: true };
}
