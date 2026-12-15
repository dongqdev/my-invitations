import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// 기본 구성(증분 캐시 등 추가 설정 없이 시작). 필요 시 R2 incrementalCache 등 추가.
export default defineCloudflareConfig({});
