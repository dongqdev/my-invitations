import { TEMPLATES } from './templatesData';
import { convert as romanizeHangul } from 'hangul-romanization';
import { parse as parseYaml } from 'yaml';

/**
 * nerdkim/wedding-invitation-for-nerds(MIT) 정적 템플릿(main/developer/terminal)에
 * 우리 폼 데이터를 주입해 `custom/<slug>/{index,main,developer,terminal}.html`을
 * 만든다(harness-mnr.3.1).
 *
 * 원본은 `invitation.conf` + `build.sh`(bash sed 치환)로 하던 일을 그대로 Node/TS로
 * 옮긴 것이다 — 토큰 표는 `app/lib/nerdkim-templates/*.html`에 실제 등장하는
 * `{{TOKEN}}` 전체를 대상으로 한다(`grep -ho '{{[A-Z0-9_]*}}' *.html | sort -u`로 확인).
 *
 * 계좌/연락처는 이 함수의 입력에 없다 — 평문이 파일에 존재할 방법 자체를 없애는
 * 설계라, 관련 토큰(`__GIFT__`)도 만들지 않는다. 대신
 * `window.__ACCOUNTS_API_BASE__`/`window.__CONTACTS_API_BASE__`/`window.__SLUG__`만
 * 주입하고, `js/private.js`(어댑터 버전)가 그 값으로 `/api/accounts/<slug>`·
 * `/api/contacts/<slug>`를 각각 fetch한다.
 */

/**
 * `lib/nerdkim-templates/config.yaml`의 스키마. 세 테마 공통으로 폼과 무관하게
 * 고정으로 뜨는 "감성 문구"만 담는다(신랑/신부 이름·날짜·장소 등 폼에서 받는
 * 값은 여전히 이 파일이 직접 계산 — config.yaml에는 없다).
 */
interface TemplateCopy {
  main: {
    releaseBanner: string;
    greeting: string;
    giftNote: string;
    blessNote: string;
    blessHint: string;
    blessPlaceholder: string;
    footerThanks: string;
    footerNote: string;
  };
  developer: {
    releaseBanner: string;
    readme: string;
    giftNote: string;
    deployIntro: string;
    deployHint: string;
    deployPlaceholder: string;
  };
  terminal: {
    bodyText: string;
    giftNote: string;
    rsvpIntro: string;
    rsvpHint: string;
    rsvpPlaceholder: string;
  };
}

/** 매 생성마다 `config.yaml`을 새로 읽는다 — 파일 하나 읽는 비용은 무시할 만하고,
 * 문구를 고친 직후 서버 재시작 없이 바로 반영되는 쪽이 캐싱보다 유용하다. */
async function loadTemplateCopy(): Promise<TemplateCopy> {
  const raw = TEMPLATES['config.yaml'];
  return parseYaml(raw) as TemplateCopy;
}

function getApiBaseUrl(): string {
  return (process.env.MY_INVITATIONS_API_BASE_URL ?? '').replace(/\/$/, '');
}

/**
 * 청첩장이 실제로 서빙되는 오리진 — `/i/<slug>`(harness-a04q)와 계좌/연락처 API가
 * 같은 오리진(invite.dongq.dev)을 쓰므로 `MY_INVITATIONS_API_BASE_URL`을 그대로
 * 재사용한다. `og:url`·개발자 테마의 `{{HOST}}` 안내 문구·테마 간 이동 링크가
 * 전부 이 값을 쓴다 — 예전엔 GitHub Pages 정적 경로(`blog.dongq.dev/.../<slug>/
 * <theme>.html`)를 가리키는 별도 상수(`MY_INVITATIONS_PUBLISH_BASE_URL`)가
 * 있었는데, 그 파일들이 더 이상 존재하지 않으므로(harness-a04q.5.3) 제거했다.
 */
function getSiteBaseUrl(): string {
  return getApiBaseUrl() || 'http://localhost:3000';
}

const THEME_PATHS: Record<string, (slug: string) => string> = {
  'main.html': (slug) => `/i/${slug}`,
  'developer.html': (slug) => `/i/${slug}/developer`,
  'terminal.html': (slug) => `/i/${slug}/terminal`,
};

export interface NerdkimInvitationInput {
  slug: string;
  title: string;
  content: string;
  groomName: string;
  brideName: string;
  /** `<input type="datetime-local">` 값 형식 ("YYYY-MM-DDTHH:mm"). 한국 예식이므로
   * 항상 KST 벽시계 시각으로 그대로 취급한다(타임존 변환 불필요) — `formatWeddingDateTime.ts`와 동일 전제. */
  weddingDateTime: string;
  mainImageUrl: string;
  galleryImageUrls: string[];
  groomFatherName: string;
  groomMotherName: string;
  brideFatherName: string;
  brideMotherName: string;
  venueName: string;
  venueHall: string;
  venueAddress: string;
  venueFloor: string;
  /** 지하철 안내. 청첩장 상단 요약(main.html의 축약 표시)과 개발자 테마의 상세
   * 표시에 같이 쓰인다 — 예전엔 두 필드(venueSubway/venueSubwayShort)로
   * 나뉘어 있었는데 사용자 요청으로 하나로 합쳤다. */
  venueSubway: string;
  venueLat: number;
  venueLng: number;
  venueMapZoom: number;
  infoSubway: string;
  infoBus: string;
  infoParking: string;
  infoMeal: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** JSON을 `<script>` 안에 안전하게 심는다 — `</script>`로 조기 종료되는 것을 막는다. */
function embedJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/** textarea가 실제로 주는 개행 문자(\n)를 `<br />`로 바꾼다. 태그 문자는 먼저 이스케이프한다.
 * (예전엔 리터럴 "\n" 두 글자만 매칭하는 정규식이라 실제 textarea 개행에는 안 맞았다 — 이
 * 페이지에서 다중 줄 오시는 길 안내를 쓴 청첩장들이 전부 한 줄로 붙어 나온 원인이었다.) */
function br(value: string): string {
  return escapeHtml(value).replace(/\n/g, '<br />');
}

/**
 * `{{#COND:KEY}}...{{/COND:KEY}}`로 감싼 블록을 처리한다 — KEY가 `emptyKeys`에
 * 있으면(그 선택 입력 필드가 비어 있으면) 마커와 내용 전부를 제거하고, 없으면
 * 마커만 벗겨내고 내용은 그대로 둔다. 토큰 치환(`{{TOKEN}}`) 전에 먼저 돌아야
 * 한다 — 블록 안의 `{{INFO_*}}`가 아직 리터럴이어야 이 정규식이 블록 경계를
 * 정확히 찾는다.
 */
function applyConditionalBlocks(html: string, emptyKeys: Set<string>): string {
  return html.replace(
    /\{\{#COND:([A-Z_]+)\}\}([\s\S]*?)\{\{\/COND:\1\}\}/g,
    (_match, key: string, inner: string) => (emptyKeys.has(key) ? '' : inner),
  );
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}

function handle(name: string): string {
  return firstName(name).toLowerCase().replace(/-/g, '');
}

const HANGUL_RE = /[가-힣]/;

function capitalize(word: string): string {
  return word ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/**
 * 이름을 "이름 성" 순서의 서구식 로마자 표기로 바꾼다(`slug.ts`와 같은
 * `hangul-romanization` 의존, 성은 첫 글자 하나로 가정 — 복성은 부정확할 수 있음).
 * `GROOM_EN_FIRST`/`GROOM_HANDLE`(및 config.js의 `.en.split(' ')[0]`)이 첫
 * 토큰을 "이름"으로 취급하므로 순서가 중요하다. 이미 영문 이름이면 그대로 쓴다.
 */
function romanizeNameEn(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return '';
  if (!HANGUL_RE.test(trimmed)) return trimmed;

  const surname = trimmed.charAt(0);
  const given = trimmed.slice(1);
  const surnameEn = capitalize(romanizeHangul(surname));
  if (!given) return surnameEn;
  return `${capitalize(romanizeHangul(given))} ${surnameEn}`;
}

interface DateParts {
  y: number;
  m: number;
  d: number;
  dow: number;
  h24: number;
  mi: number;
}

const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
const WEEKDAY_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTH_EN = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER',
];

/** `formatWeddingDateTime.ts`와 동일한 전제(문자열 직접 파싱, `Date.UTC`는 요일 계산에만) */
function parseDateTimeParts(value: string): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const [, yearStr, monthStr, dayStr, hourStr, minuteStr] = match;
  const y = Number(yearStr);
  const m = Number(monthStr);
  const d = Number(dayStr);
  const h24 = Number(hourStr);
  const mi = Number(minuteStr);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, dow, h24, mi };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** groom/bride 한쪽의 nerdkim `person` JSON 조각. 이름/역할 외 항목은 폼에서 안 받으므로 빈 값. */
function personJson(name: string, parentsCsv: string, nameEn: string, role: string) {
  return {
    name,
    short: name,
    en: nameEn,
    initial: name.charAt(0) || '',
    role,
    parents: parentsCsv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    rankKo: '',
    rank: '',
    mbti: '',
    hobby: '',
    note: '',
    photo: '',
    photoFocus: '50% 30%',
    photoZoom: 1,
  };
}

function nth(csv: string, n: number): string {
  const parts = csv
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return parts[n] ?? '';
}

/** 위경도/줌이 미입력(0)이면 지도 관련 링크를 만들지 않는다 — venueLat/Lng는 0이 "미입력" 규약(harness-mnr.1.1). */
function buildMapUrls(
  venueName: string,
  lat: number,
  lng: number,
): { naver: string; kakao: string } {
  if (!lat || !lng) return { naver: '', kakao: '' };
  const label = encodeURIComponent(venueName || '예식장');
  return {
    naver: `https://map.naver.com/p/search/${label}?c=${lng},${lat},17,0,0,0,dh`,
    kakao: `https://map.kakao.com/link/map/${label},${lat},${lng}`,
  };
}

/**
 * '오시는 길'에 넣을 임베드 지도 URL(iframe src). 네이버 지도 JS SDK는 도메인 등록된
 * client key가 있어야 떠서, 키 없이도 뜨는 Google Maps "URL 방식"(output=embed)으로
 * 바꾼다 — API 키/등록 불필요, 마커 표시, 인터랙티브.
 *
 * 위경도가 유효하면 `q=위도,경도`(+줌)로 정확한 핀을, 미입력(0)이면 주소(없으면
 * 예식장명)를 `q=<검색어>`로 넣어 Google이 그 장소를 찾아 보여준다 — 폼으로 만든
 * 청첩장은 위경도가 0이라도 주소만 있으면 지도가 뜬다. 좌표·주소·예식장명이 전부
 * 비어 있을 때만 빈 문자열을 돌려주고 템플릿은 iframe 대신 폴백 문구를 유지한다.
 */
function buildMapEmbedUrl(
  lat: number,
  lng: number,
  zoom: number,
  venueAddress: string,
  venueName: string,
): string {
  if (lat && lng) {
    const z = zoom || 17;
    return `https://maps.google.com/maps?q=${lat},${lng}&z=${z}&hl=ko&output=embed`;
  }
  const query = (venueAddress || venueName || '').trim();
  if (!query) return '';
  return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&hl=ko&output=embed`;
}

export interface GeneratedInvitation {
  /** 파일명(예: "index.html") → 파일 내용. */
  files: Map<string, string>;
}

const THEME_FILES: { file: string; ogTokenKey: string }[] = [
  { file: 'main.html', ogTokenKey: 'OG_IMAGE_MAIN' },
  { file: 'developer.html', ogTokenKey: 'OG_IMAGE_DEV' },
  { file: 'terminal.html', ogTokenKey: 'OG_IMAGE_TERMINAL' },
];

export async function generateNerdkimInvitation(
  input: NerdkimInvitationInput,
): Promise<GeneratedInvitation> {
  const copy = await loadTemplateCopy();
  const parts = parseDateTimeParts(input.weddingDateTime);
  if (!parts) {
    throw new Error(`weddingDateTime을 해석할 수 없습니다: ${input.weddingDateTime}`);
  }
  const { y, m, d, dow, h24, mi } = parts;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const ampmKo = h24 < 12 ? '오전' : '오후';
  const dateKo = `${y}년 ${m}월 ${d}일 ${WEEKDAY_KO[dow]}요일`;
  const timeKo = mi === 0 ? `${ampmKo} ${h12}시` : `${ampmKo} ${h12}시 ${mi}분`;

  const venueAddressFull = [input.venueAddress, input.venueFloor].filter(Boolean).join(' ');
  const mapUrls = buildMapUrls(input.venueName, input.venueLat, input.venueLng);
  const mapEmbedUrl = buildMapEmbedUrl(
    input.venueLat,
    input.venueLng,
    input.venueMapZoom,
    input.venueAddress,
    input.venueName,
  );

  const groomParents = `${input.groomFatherName}, ${input.groomMotherName}`
    .replace(/^,\s*|,\s*$/g, '')
    .trim();
  const brideParents = `${input.brideFatherName}, ${input.brideMotherName}`
    .replace(/^,\s*|,\s*$/g, '')
    .trim();

  const groomParentsCsv = [input.groomFatherName, input.groomMotherName].filter(Boolean).join(',');
  const brideParentsCsv = [input.brideFatherName, input.brideMotherName].filter(Boolean).join(',');

  // 영문 이름은 별도 입력칸이 없다 — slug.ts와 동일하게 hangul-romanization으로
  // 자동 변환한다("이름 성" 순서. GROOM_ROLE/BRIDE_ROLE은 신랑/신부 구분 자체가
  // role이므로 폼 입력 없이 고정값).
  const groomNameEn = romanizeNameEn(input.groomName);
  const brideNameEn = romanizeNameEn(input.brideName);
  const GROOM_ROLE = '신랑';
  const BRIDE_ROLE = '신부';

  const host = new URL(getSiteBaseUrl()).host;

  // {{TOKEN}} 표 — HTML 3종에 실제로 등장하는 토큰 전부.
  const baseTokens: Record<string, string> = {
    TITLE: input.title,
    CONTENT: br(input.content),

    GROOM_NAME: input.groomName,
    GROOM_NAME_SHORT: input.groomName,
    GROOM_NAME_EN: groomNameEn,
    GROOM_ROLE,
    GROOM_PARENTS: groomParents,
    GROOM_PARENTS_0: nth(groomParentsCsv, 0),
    GROOM_PARENTS_1: nth(groomParentsCsv, 1),
    GROOM_RANK_KO: '',
    GROOM_RANK_EXPR: '',
    GROOM_EN_FIRST: firstName(groomNameEn),
    GROOM_HANDLE: handle(groomNameEn),

    BRIDE_NAME: input.brideName,
    BRIDE_NAME_SHORT: input.brideName,
    BRIDE_NAME_EN: brideNameEn,
    BRIDE_ROLE,
    BRIDE_PARENTS: brideParents,
    BRIDE_PARENTS_0: nth(brideParentsCsv, 0),
    BRIDE_PARENTS_1: nth(brideParentsCsv, 1),
    BRIDE_RANK_KO: '',
    BRIDE_RANK_EXPR: '',
    BRIDE_EN_FIRST: firstName(brideNameEn),
    BRIDE_HANDLE: handle(brideNameEn),

    VENUE_NAME: input.venueName,
    VENUE_HALL: input.venueHall,
    VENUE_SUBWAY: input.venueSubway,
    VENUE_SUBWAY_SHORT: input.venueSubway,
    VENUE_ADDRESS_FULL: venueAddressFull,

    MAP_NAVER_URL: mapUrls.naver,
    MAP_KAKAO_URL: mapUrls.kakao,
    MAP_EMBED_URL: mapEmbedUrl,

    WEDDING_DATE_KO: dateKo,
    WEDDING_DATETIME_KO: `${dateKo} ${timeKo}`,
    WEDDING_DATE_ISO: `${y}-${pad2(m)}-${pad2(d)}`,
    WEDDING_DATE_DOT: `${y}.${pad2(m)}.${pad2(d)}`,
    WEDDING_YEAR: String(y),
    WEDDING_YEAR_MONTH_KO: `${y}년 ${m}월`,
    WEDDING_MONTH_EN: MONTH_EN[m - 1],
    WEDDING_DAY_EN: WEEKDAY_EN[dow],
    WEDDING_TIME_EN: `${h24 < 12 ? 'AM' : 'PM'} ${h12}:${pad2(mi)}`,
    FIRST_MET_ISO: `${y}-${pad2(m)}-${pad2(d)}`,

    INFO_SUBWAY: br(input.infoSubway),
    INFO_BUS: br(input.infoBus),
    INFO_PARKING: br(input.infoParking),
    INFO_MEAL: br(input.infoMeal),

    HOST: host,

    // config.yaml에서 읽은 고정 문구. INFO_*와 같은 이유로 이스케이프 대상에서
    // 제외한다(아래 escapedTokens 계산 참고) — 개발자가 직접 관리하는 신뢰된
    // HTML(<br />, <span> 등)이 이미 값 안에 포함돼 있다.
    COPY_MAIN_RELEASE_BANNER: copy.main.releaseBanner,
    COPY_MAIN_GREETING: copy.main.greeting,
    COPY_MAIN_GIFT_NOTE: copy.main.giftNote,
    COPY_MAIN_BLESS_NOTE: copy.main.blessNote,
    COPY_MAIN_BLESS_HINT: copy.main.blessHint,
    COPY_MAIN_BLESS_PLACEHOLDER: copy.main.blessPlaceholder,
    COPY_MAIN_FOOTER_THANKS: copy.main.footerThanks,
    COPY_MAIN_FOOTER_NOTE: copy.main.footerNote,

    COPY_DEV_RELEASE_BANNER: copy.developer.releaseBanner,
    COPY_DEV_README: copy.developer.readme,
    COPY_DEV_GIFT_NOTE: copy.developer.giftNote,
    COPY_DEV_DEPLOY_INTRO: copy.developer.deployIntro,
    COPY_DEV_DEPLOY_HINT: copy.developer.deployHint,
    COPY_DEV_DEPLOY_PLACEHOLDER: copy.developer.deployPlaceholder,

    COPY_TERMINAL_BODY_TEXT: copy.terminal.bodyText,
    COPY_TERMINAL_GIFT_NOTE: copy.terminal.giftNote,
    COPY_TERMINAL_RSVP_INTRO: copy.terminal.rsvpIntro,
    COPY_TERMINAL_RSVP_HINT: copy.terminal.rsvpHint,
    COPY_TERMINAL_RSVP_PLACEHOLDER: copy.terminal.rsvpPlaceholder,
  };

  // 사람 입력이 그대로 HTML 텍스트로 들어가는 토큰은 이스케이프한다(br()이 이미
  // 이스케이프까지 마친 INFO_*·CONTENT, config.yaml에서 그대로 가져온 COPY_*는 제외).
  const PRE_ESCAPED_KEYS = new Set(['CONTENT']);
  const escapedTokens: Record<string, string> = {};
  for (const [key, value] of Object.entries(baseTokens)) {
    const alreadyEscaped =
      key.startsWith('INFO_') || key.startsWith('COPY_') || PRE_ESCAPED_KEYS.has(key);
    escapedTokens[key] = alreadyEscaped ? value : escapeHtml(value);
  }

  const weddingJson = {
    at: `${y}-${pad2(m)}-${pad2(d)}T${pad2(h24)}:${pad2(mi)}:00+09:00`,
    firstMetAt: `${y}-${pad2(m)}-${pad2(d)}T${pad2(h24)}:${pad2(mi)}:00+09:00`,
    groom: personJson(input.groomName, groomParentsCsv, groomNameEn, GROOM_ROLE),
    bride: personJson(input.brideName, brideParentsCsv, brideNameEn, BRIDE_ROLE),
    venue: {
      name: input.venueName,
      hall: input.venueHall,
      address: input.venueAddress,
      floor: input.venueFloor,
      addressCopy: venueAddressFull,
      subway: input.venueSubway,
      subwayShort: input.venueSubway,
      lat: input.venueLat,
      lng: input.venueLng,
      zoom: input.venueMapZoom || 17,
    },
    map: { naver: mapUrls.naver, kakao: mapUrls.kakao },
    photos: {
      main: input.mainImageUrl,
      mainDev: input.mainImageUrl,
      bless: input.mainImageUrl,
      gallery: input.galleryImageUrls,
      galleryPageOrder: {},
    },
  };

  // 오시는 길/식사 안내는 전부 선택 입력이다 — 비어 있는 항목은 "제목만 있고
  // 내용은 없는" 상자를 보여주는 대신 그 항목(제목+내용) 전체를 감춘다.
  // 템플릿의 {{#COND:KEY}}...{{/COND:KEY}} 블록이 이 표를 기준으로 사라지거나
  // 마커만 벗겨진다.
  const emptyInfoKeys = new Set<string>(
    (['INFO_SUBWAY', 'INFO_BUS', 'INFO_PARKING', 'INFO_MEAL'] as const).filter((key) => {
      const raw = {
        INFO_SUBWAY: input.infoSubway,
        INFO_BUS: input.infoBus,
        INFO_PARKING: input.infoParking,
        INFO_MEAL: input.infoMeal,
      }[key];
      return raw.trim() === '';
    }),
  );

  // 좌표도 없고 주소·예식장명도 전부 없어 임베드 URL을 못 만들 때만 지도(iframe)
  // 블록을 통째로 지우고 기존 폴백 문구를 남긴다(주소만 있어도 지도는 뜬다).
  if (!mapEmbedUrl) emptyInfoKeys.add('MAP_EMBED');

  const files = new Map<string, string>();

  for (const theme of THEME_FILES) {
    let html = TEMPLATES[theme.file];

    html = applyConditionalBlocks(html, emptyInfoKeys);

    const siteBaseUrl = getSiteBaseUrl();
    const pageUrl = `${siteBaseUrl}${THEME_PATHS[theme.file](input.slug)}`;
    const tokens: Record<string, string> = {
      ...escapedTokens,
      PAGE_URL: pageUrl,
      URL_MAIN: THEME_PATHS['main.html'](input.slug),
      URL_DEVELOPER: THEME_PATHS['developer.html'](input.slug),
      URL_TERMINAL: THEME_PATHS['terminal.html'](input.slug),
      OG_IMAGE_MAIN: '',
      OG_IMAGE_DEV: '',
      OG_IMAGE_TERMINAL: '',
      [theme.ogTokenKey]: input.mainImageUrl,
    };

    for (const [key, value] of Object.entries(tokens)) {
      html = html.split(`{{${key}}}`).join(value);
    }

    // css/js를 인라인해 파일 하나로 자기완결시킨다(기존 index.html 배포 관례와 동일).
    html = await inlineCss(html, theme.file);
    html = await inlineJs(html, theme.file, input.slug, weddingJson);

    // developer.js/config.js가 참조하는 assets(kakao.png, assets/ai/*.svg)의 base.
    // 예전엔 GitHub Pages에서 custom/<slug>/theme.html과 같은 깊이인
    // custom/_shared/를 상대경로('../_shared')로 가리켰다 — `/i/<slug>`와
    // `/i/<slug>/developer`는 깊이가 서로 달라 그 가정이 깨진다. 이제 이 파일들은
    // Next.js가 직접 서빙하는 app/public/shared/에 있으므로 절대 경로로 고정한다.
    html = html.replace(
      '<head>',
      `<head>\n  <script>window.__INV__='/shared';window.__PHOTOS__='';</script>`,
    );

    files.set(theme.file, html);
  }

  // index.html은 main.html의 사본(원본 build.sh의 DEFAULT_VERSION=main 관례와 동일).
  const mainHtml = files.get('main.html');
  if (mainHtml) files.set('index.html', mainHtml);

  return { files };
}

async function inlineCss(html: string, themeFile: string): Promise<string> {
  const cssFile = themeFile.replace('.html', '.css');
  const linkPattern = new RegExp(`<link rel="stylesheet" href="css/${cssFile}" />`);
  if (!linkPattern.test(html)) return html;
  const css = TEMPLATES[`css/${cssFile}`];
  return html.replace(linkPattern, `<style>\n${css}\n</style>`);
}

async function inlineJs(
  html: string,
  themeFile: string,
  slug: string,
  weddingJson: unknown,
): Promise<string> {
  const themeJsFile = {
    'main.html': 'main.js',
    'developer.html': 'developer.js',
    'terminal.html': 'terminal.js',
  }[themeFile];
  if (!themeJsFile) return html;

  const configJs = TEMPLATES['js/config.js'];
  const privateJs = TEMPLATES['js/private.js'];
  const themeJs = TEMPLATES[`js/${themeJsFile}`];

  const dataScript =
    `window.__WEDDING__=${embedJson(weddingJson)};` +
    `window.__SLUG__=${embedJson(slug)};` +
    `window.__ACCOUNTS_API_BASE__=${embedJson(getApiBaseUrl())};` +
    `window.__CONTACTS_API_BASE__=${embedJson(getApiBaseUrl())};` +
    `window.__NO_API__=true;`;

  const scriptBlock =
    `<script>\n${dataScript}\n</script>\n` +
    `<script>\n${configJs}\n</script>\n` +
    `<script>\n${privateJs}\n</script>\n` +
    `<script>\n${themeJs}\n</script>`;

  return html.replace(
    /<script src="js\/config\.js"><\/script>\n<!--#PRIVATE#--><script src="js\/private\.js"><\/script>\n<script src="js\/[a-z]+\.js"><\/script>/,
    scriptBlock,
  );
}
