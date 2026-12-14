/**
 * 커스텀 워커 엔트리 — OpenNext가 생성한 워커(`.open-next/worker.js`)의 fetch는 그대로
 * 위임하고, 여기에 Cron용 `scheduled` 핸들러만 덧붙인다. wrangler.jsonc의 `main`이 이
 * 파일을 가리킨다(기존 `.open-next/worker.js` 대신).
 *
 * scheduled 핸들러는 OpenNext 요청 컨텍스트 밖에서 돌아 `getCloudflareContext()`를 쓸 수
 * 없으므로, 바인딩(env)을 `runAutoDelete`에 직접 넘긴다(자동삭제는 D1/R2만 쓴다).
 *
 * `.open-next/worker.js`는 `opennextjs-cloudflare build`가 생성하는 파일이라 빌드 전에는
 * 존재하지 않는다 — 타입은 `open-next-worker.d.ts`의 앰비언트 선언으로 해결한다(빌드 유무와
 * 무관하게 import가 해석된다).
 */
import openNextWorker from './.open-next/worker.js';
import { runAutoDelete } from './lib/autoDelete';

const base = openNextWorker as { fetch: ExportedHandlerFetchHandler<CloudflareEnv> };

export default {
  fetch: base.fetch,
  async scheduled(_event: ScheduledController, env: CloudflareEnv, ctx: ExecutionContext) {
    ctx.waitUntil(runAutoDelete(env));
  },
} satisfies ExportedHandler<CloudflareEnv>;
