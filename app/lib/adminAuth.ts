import { getCloudflareContext } from '@opennextjs/cloudflare';
import { sha256Hex } from './authCrypto';

/**
 * 운영자(관리자) 자격 검증 — `/admin` 로그인 폼이 쓴다.
 *
 * 비교 대상 값은 wrangler 시크릿 `env.ADMIN_EMAIL` / `env.ADMIN_PASSWORD`에서만 읽고,
 * 코드/문서/커밋에는 넣지 않는다(이름으로만 참조). 둘 중 하나라도 미설정이면 로그인은
 * 항상 실패한다(=관리자 접근 불가).
 *
 * 타이밍 공격 방지: 입력과 기대값을 각각 SHA-256 16진수(고정 64자)로 해시한 뒤
 * 상수시간 비교한다 — 길이·조기탈출로 정보가 새지 않는다. 이메일은 트림·소문자화 후 비교.
 */

/** 두 문자열을 길이 정보 없이 상수시간으로 비교(각각 고정 길이 해시로 바꿔 대조). */
async function constantTimeEquals(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let diff = 0;
  for (let i = 0; i < ha.length; i += 1) diff |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return diff === 0;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** 이메일+비밀번호가 운영자 자격과 일치하면 운영자 이메일을 반환, 아니면 null. */
export async function verifyAdminCredentials(
  email: string,
  password: string,
): Promise<string | null> {
  const { env } = getCloudflareContext();
  const adminEmail = env.ADMIN_EMAIL;
  const adminPassword = env.ADMIN_PASSWORD;
  if (!adminEmail || !adminPassword) {
    console.error(
      'ADMIN_EMAIL / ADMIN_PASSWORD 시크릿이 설정되지 않아 관리자 로그인이 불가합니다.',
    );
    return null;
  }
  // 두 비교를 모두 수행(early-return 없이)해 타이밍 차이를 줄인다.
  const emailOk = await constantTimeEquals(normalizeEmail(email), normalizeEmail(adminEmail));
  const passwordOk = await constantTimeEquals(password, adminPassword);
  return emailOk && passwordOk ? normalizeEmail(adminEmail) : null;
}
