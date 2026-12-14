// 시크릿(wrangler secret)은 wrangler types가 못 잡으므로 여기서 CloudflareEnv에 보강 선언.
interface CloudflareEnv {
  /** Resend API 키 — `wrangler secret put RESEND_API_KEY`로 주입(공통 env에서). */
  RESEND_API_KEY: string;
  /** 청첩장 서빙 오리진(이메일/og 절대링크). 비면 상대경로/로컬 fallback. 컷오버 시 설정. */
  MY_INVITATIONS_API_BASE_URL?: string;
}
