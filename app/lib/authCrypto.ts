import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * 인증 게이트/수정 세션용 암호 유틸 — 전부 WebCrypto(Workers 런타임 전역 `crypto.subtle`)
 * 기반이라 Node 전용 모듈이 없다.
 *
 * - 서명 쿠키(HMAC-SHA256): 이메일 인증/수정 세션을 서버가 변조 불가능하게 담는다.
 * - 해시(SHA-256): 관리(수정)코드·원클릭 수정 토큰을 D1에 "해시로만" 저장하기 위함.
 *
 * 키/솔트는 wrangler secret `CREATE_GATE_SECRET` 하나에서 파생한다 — 값은 코드/문서/
 * 커밋 어디에도 넣지 않고 이름으로만 참조한다(실제 값 주입은 운영자가 `wrangler secret
 * put CREATE_GATE_SECRET`). 미설정 시 서명/검증이 전부 실패(=인증 불가)하도록 던진다.
 */

function getSecret(): string {
  const secret = getCloudflareContext().env.CREATE_GATE_SECRET;
  if (!secret) {
    throw new Error(
      'CREATE_GATE_SECRET 시크릿이 설정되지 않았습니다. `wrangler secret put CREATE_GATE_SECRET`로 주입하세요.',
    );
  }
  return secret;
}

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '==='.slice((base64.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** 입력 문자열을 SHA-256 16진수 문자열로. 솔트로 시크릿을 섞어 레인보우테이블을 막는다. */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(input));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 관리(수정)코드 해시 — slug를 섞어 코드가 슬러그에 묶이게 한다. */
export function hashManageCode(slug: string, code: string): Promise<string> {
  return sha256Hex(`manage:${slug}:${code}:${getSecret()}`);
}

/** 원클릭 수정 토큰 해시 — 토큰 자체가 전역 유일·추측불가라 slug를 섞지 않는다(토큰으로 역조회). */
export function hashEditToken(token: string): Promise<string> {
  return sha256Hex(`edit:${token}:${getSecret()}`);
}

async function hmacKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(getSecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

/** 상수시간 비교(길이 다르면 즉시 false). */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface SessionPayload {
  /** 세션 종류: 'gate'(이메일 인증) · 'edit'(수정 세션) · 'admin'(운영자 관리자 세션). */
  t: 'gate' | 'edit' | 'admin';
  /** 인증된 이메일(소유자/운영자). */
  e: string;
  /** 수정 세션일 때 대상 청첩장 슬러그. */
  s?: string;
  /** 만료 시각(epoch ms). */
  exp: number;
}

/** payload를 서명해 `base64url(json).base64url(hmac)` 토큰으로 만든다. */
export async function signSession(payload: SessionPayload): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await hmacKey();
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
  return `${body}.${toBase64Url(new Uint8Array(sig))}`;
}

/** 토큰을 검증해 payload를 돌려준다. 서명 불일치·만료·형식오류면 null. */
export async function verifySession(
  token: string | undefined | null,
): Promise<SessionPayload | null> {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.', 2);
  if (!body || !sig) return null;
  try {
    const key = await hmacKey();
    const expected = await crypto.subtle.sign('HMAC', key, encoder.encode(body));
    if (!timingSafeEqual(sig, toBase64Url(new Uint8Array(expected)))) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as SessionPayload;
    if (typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

const EMAIL_CODE_ALPHABET = '0123456789';
/** 혼동 쉬운 문자(0/O, 1/I/L) 제외한 대문자+숫자 — 관리코드/토큰용. */
const SAFE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** 암호학적 난수로 주어진 알파벳에서 길이 n의 문자열을 만든다. */
function randomString(n: number, alphabet: string): string {
  const bytes = new Uint8Array(n);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < n; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return out;
}

/** 6자리 이메일 인증 코드. */
export function generateEmailCode(): string {
  return randomString(6, EMAIL_CODE_ALPHABET);
}

/** 10자리 관리(수정)코드 — 혼동 문자 제외. */
export function generateManageCode(): string {
  return randomString(10, SAFE_ALPHABET);
}

/** 원클릭 수정 토큰 — URL에 노출되므로 충분히 길게(32자). */
export function generateEditToken(): string {
  return randomString(32, SAFE_ALPHABET);
}
