import { getCloudflareContext } from '@opennextjs/cloudflare';

/**
 * (CF 이관) 기존 aws-sdk(S3 호환 API) 대신 Cloudflare R2 네이티브 바인딩(env.IMAGES_R2)을
 * 쓴다 — 자격증명/엔드포인트 불필요(바인딩이 곧 접근권). 버킷(dongq-storage-10)은 여러 앱이
 * 공유하고 이 앱은 키 프리픽스(my-invitations)로만 구분한다. 공개 URL은 버킷의 r2.dev 공개
 * 베이스(R2_PUBLIC_URL)로 만든다. 서버 전용 모듈.
 */

/**
 * 바이트를 R2에 업로드하고 공개 URL을 반환한다.
 *
 * 키 자체는 UTF-8(한글 파일명 포함)을 그대로 쓰고, 공개 URL을 만들 때만 세그먼트별로
 * encodeURIComponent 한다("/"는 경로 구분자라 인코딩하지 않음).
 */
export async function uploadToR2(
  body: ArrayBuffer | Uint8Array,
  key: string,
  contentType: string,
): Promise<string> {
  const { env } = getCloudflareContext();
  const publicBase = (env.R2_PUBLIC_URL ?? '').replace(/\/$/, '');
  if (!publicBase) {
    throw new Error('R2_PUBLIC_URL 환경변수가 필요합니다.');
  }

  await env.IMAGES_R2.put(key, body, {
    httpMetadata: { contentType },
  });

  const encodedKey = key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${publicBase}/${encodedKey}`;
}
