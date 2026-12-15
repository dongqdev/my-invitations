import { cookies } from 'next/headers';
import { signSession, verifySession, type SessionPayload } from './authCrypto';

/**
 * 인증 게이트/수정 세션 쿠키의 읽기·쓰기 헬퍼(Route Handler 전용 — `cookies()`로 응답에
 * Set-Cookie를 붙인다). 쿠키 값은 HMAC 서명 토큰이라 변조 불가능하다.
 *
 * - `mi_gate`: 이메일 인증 완료(생성 게이트 통과). 수명 2시간.
 * - `mi_edit`: 특정 청첩장(slug) 수정 세션. 수명 1시간.
 */

export const GATE_COOKIE = 'mi_gate';
export const EDIT_COOKIE = 'mi_edit';
export const ADMIN_COOKIE = 'mi_admin';

const GATE_TTL_MS = 2 * 60 * 60 * 1000; // 2시간
const EDIT_TTL_MS = 60 * 60 * 1000; // 1시간
const ADMIN_TTL_MS = 8 * 60 * 60 * 1000; // 8시간(운영자 세션)

/** localhost(http) 개발에서는 Secure 쿠키가 저장되지 않으므로 http면 secure를 끈다. */
function isSecureRequest(request: Request): boolean {
  try {
    const proto = request.headers.get('x-forwarded-proto');
    if (proto) return proto.split(',')[0].trim() === 'https';
    return new URL(request.url).protocol === 'https:';
  } catch {
    return true;
  }
}

async function setSessionCookie(
  request: Request,
  name: string,
  payload: SessionPayload,
  ttlMs: number,
): Promise<void> {
  const token = await signSession(payload);
  const store = await cookies();
  store.set(name, token, {
    httpOnly: true,
    secure: isSecureRequest(request),
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(ttlMs / 1000),
  });
}

/** 이메일 인증 게이트 세션을 발급한다. */
export async function setGateSession(request: Request, email: string): Promise<void> {
  await setSessionCookie(
    request,
    GATE_COOKIE,
    { t: 'gate', e: email, exp: Date.now() + GATE_TTL_MS },
    GATE_TTL_MS,
  );
}

/** 수정 세션을 발급한다(대상 slug + 소유 이메일). */
export async function setEditSession(request: Request, slug: string, email: string): Promise<void> {
  await setSessionCookie(
    request,
    EDIT_COOKIE,
    { t: 'edit', e: email, s: slug, exp: Date.now() + EDIT_TTL_MS },
    EDIT_TTL_MS,
  );
}

/**
 * 수정 세션 쿠키의 {name, value, options}를 만든다 — 리다이렉트 응답처럼 `cookies()` 스토어
 * 대신 응답 객체에 직접 쿠키를 붙여야 하는 경우(원클릭 /edit/<token>)에 쓴다.
 */
export async function buildEditSessionCookie(
  request: Request,
  slug: string,
  email: string,
): Promise<{ name: string; value: string; options: Record<string, unknown> }> {
  const value = await signSession({ t: 'edit', e: email, s: slug, exp: Date.now() + EDIT_TTL_MS });
  return {
    name: EDIT_COOKIE,
    value,
    options: {
      httpOnly: true,
      secure: isSecureRequest(request),
      sameSite: 'lax',
      path: '/',
      maxAge: Math.floor(EDIT_TTL_MS / 1000),
    },
  };
}

/** 게이트 세션의 인증 이메일을 반환(없거나 무효면 null). */
export async function readGateSession(): Promise<string | null> {
  const token = (await cookies()).get(GATE_COOKIE)?.value;
  const payload = await verifySession(token);
  return payload && payload.t === 'gate' ? payload.e : null;
}

/** 수정 세션의 {slug, email}을 반환(없거나 무효면 null). */
export async function readEditSession(): Promise<{ slug: string; email: string } | null> {
  const token = (await cookies()).get(EDIT_COOKIE)?.value;
  const payload = await verifySession(token);
  if (!payload || payload.t !== 'edit' || !payload.s) return null;
  return { slug: payload.s, email: payload.e };
}

export async function clearEditSession(): Promise<void> {
  (await cookies()).delete(EDIT_COOKIE);
}

/** 게이트 세션을 소비(만료)한다 — 생성 1회 성공 후 재인증을 강제하기 위해 쓴다. */
export async function clearGateSession(): Promise<void> {
  (await cookies()).delete(GATE_COOKIE);
}

/** 운영자(관리자) 세션을 발급한다. `/admin` 전 페이지 + `/api/admin/*`가 이 쿠키로 보호된다. */
export async function setAdminSession(request: Request, email: string): Promise<void> {
  await setSessionCookie(
    request,
    ADMIN_COOKIE,
    { t: 'admin', e: email, exp: Date.now() + ADMIN_TTL_MS },
    ADMIN_TTL_MS,
  );
}

/** 관리자 세션의 운영자 이메일을 반환(없거나 무효면 null). */
export async function readAdminSession(): Promise<string | null> {
  const token = (await cookies()).get(ADMIN_COOKIE)?.value;
  const payload = await verifySession(token);
  return payload && payload.t === 'admin' ? payload.e : null;
}

export async function clearAdminSession(): Promise<void> {
  (await cookies()).delete(ADMIN_COOKIE);
}
