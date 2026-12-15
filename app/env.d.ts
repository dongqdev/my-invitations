// 시크릿(wrangler secret)은 wrangler types가 못 잡으므로 여기서 CloudflareEnv에 보강 선언.
interface CloudflareEnv {
  /** Resend API 키 — `wrangler secret put RESEND_API_KEY`로 주입(공통 env에서). */
  RESEND_API_KEY: string;
  /**
   * 인증 게이트/수정 세션 서명(HMAC) 및 관리코드·수정토큰 해시의 비밀 키.
   * `wrangler secret put CREATE_GATE_SECRET`로 주입(운영자). 코드/문서/커밋에 값을 넣지 않는다.
   * 미설정 시 인증 흐름이 전부 실패한다(authCrypto.ts가 throw).
   */
  CREATE_GATE_SECRET: string;
  /** 청첩장 서빙 오리진(이메일/og 절대링크). 비면 상대경로/로컬 fallback. 컷오버 시 설정. */
  MY_INVITATIONS_API_BASE_URL?: string;
  /**
   * 운영자(관리자) 로그인 이메일 — `/admin` 접근 자격. `wrangler secret put ADMIN_EMAIL`로
   * 주입(운영자). 값은 코드/문서/커밋에 넣지 않고 이름으로만 참조한다. 미설정 시 관리자
   * 로그인이 항상 실패한다(adminAuth.ts).
   */
  ADMIN_EMAIL?: string;
  /** 운영자(관리자) 로그인 비밀번호. `wrangler secret put ADMIN_PASSWORD`로 주입(운영자). */
  ADMIN_PASSWORD?: string;
}
