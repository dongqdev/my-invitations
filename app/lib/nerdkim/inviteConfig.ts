import { getCloudflareContext } from '@opennextjs/cloudflare';
import type { NerdkimInvitationInput } from './generateInvitation';

/**
 * 청첩장 데이터 저장소 — `accountStore.ts`/`contactStore.ts`와 같은 패턴. (CF 이관)
 * 서버 로컬 fs에서 Cloudflare D1(테이블 `invite_configs`, slug→JSON)로 전환. git에는
 * 코드만 남고 청첩장 데이터는 D1에 둔다(계좌/연락처와 같은 저장소 계열).
 */
export type InviteConfig = Omit<NerdkimInvitationInput, 'slug'>;

function assertSafeSlug(slug: string): void {
  if (!slug || slug.includes('/') || slug.includes('\\') || slug.includes('..')) {
    throw new Error(`유효하지 않은 슬러그입니다: ${JSON.stringify(slug)}`);
  }
}

function db(): D1Database {
  return getCloudflareContext().env.my_invitations;
}

/** 슬러그 키로 청첩장 데이터를 저장한다(있으면 덮어쓴다). */
export async function saveInviteConfig(slug: string, config: InviteConfig): Promise<void> {
  assertSafeSlug(slug);
  await db()
    .prepare(
      'INSERT INTO invite_configs (slug, data, updated_at) VALUES (?1, ?2, ?3) ' +
        'ON CONFLICT(slug) DO UPDATE SET data = ?2, updated_at = ?3',
    )
    .bind(slug, JSON.stringify(config), Date.now())
    .run();
}

/**
 * 슬러그 키로 청첩장 데이터를 읽어 `NerdkimInvitationInput`으로 반환한다. 저장된
 * 적 없으면 null을 반환한다(호출자가 404로 대응할 수 있게 — throw하지 않는다).
 */
export async function loadInviteConfig(slug: string): Promise<NerdkimInvitationInput | null> {
  assertSafeSlug(slug);
  const row = await db()
    .prepare('SELECT data FROM invite_configs WHERE slug = ?1')
    .bind(slug)
    .first<{ data: string }>();
  if (!row) return null;
  const config = JSON.parse(row.data) as InviteConfig;
  return { ...config, slug };
}

/** 슬러그 충돌 검사용 — `lib/slug.ts`의 `resolveInvitationSlug`가 기본 checkExists로 쓴다. */
export async function inviteConfigExists(slug: string): Promise<boolean> {
  return (await loadInviteConfig(slug)) !== null;
}
