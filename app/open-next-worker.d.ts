/**
 * `worker.ts`가 import하는 OpenNext 생성 워커(`./.open-next/worker.js`)의 앰비언트 타입.
 *
 * 이 파일은 `opennextjs-cloudflare build`가 만들어내는 산출물이라 빌드 전에는 디스크에
 * 없고 git에도 올라가지 않는다. 와일드카드 모듈 선언으로 타입을 고정해 두면, 실제 파일이
 * 있든 없든(갓 체크아웃한 상태 포함) `worker.ts`의 import가 항상 해석돼 tsc가 통과한다.
 * (실제 파일이 존재할 때는 그쪽 추론 타입이 우선하고, 이 선언은 폴백으로만 쓰인다.)
 */
declare module '*/.open-next/worker.js' {
  const worker: { fetch: ExportedHandlerFetchHandler<CloudflareEnv> };
  export default worker;
}
