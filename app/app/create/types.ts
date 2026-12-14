/**
 * 청첩장 입력 폼의 상태 형태.
 *
 * 이후 태스크(정적 생성 파이프라인)가 이 형태를 그대로 이어받아 사용할 수 있도록 export
 * 한다. 이미지 필드는 선택 직후에는 로컬 File 객체 + blob 미리보기 URL을 담고 있다가,
 * 폼 제출(R2 업로드) 시점에 `mainImagePreviewUrl`/`GalleryImage.previewUrl`이 R2 공개
 * URL로 교체된다(InvitationForm.tsx의 handleSubmit 참고) — 이후 미리보기는 그 필드를
 * blob/공개 URL 구분 없이 그대로 렌더링한다.
 */

export interface BankAccount {
  bank: string;
  holder: string;
  accountNumber: string;
}

export interface ParentInfo {
  name: string;
  account: BankAccount;
}

export interface GalleryImage {
  id: string;
  /** 새로 고른 이미지는 File, 수정 모드에서 불러온 기존 이미지는 null(previewUrl이 이미 R2 공개 URL). */
  file: File | null;
  previewUrl: string;
}

export type ParentKey =
  'groomOwn' | 'brideOwn' | 'groomFather' | 'groomMother' | 'brideFather' | 'brideMother';

/** `@/lib/contactTypes`의 `ContactKey`와 동일한 키 집합(그쪽은 서버 전용 모듈이라
 * 클라이언트 폼에서 바로 import할 수 없어 여기 따로 둔다 — 값은 항상 같이 맞춘다). */
export type PhoneKey =
  'groom' | 'bride' | 'groomFather' | 'groomMother' | 'brideFather' | 'brideMother';

export interface InvitationFormData {
  mainImage: File | null;
  mainImagePreviewUrl: string | null;
  galleryImages: GalleryImage[];
  title: string;
  content: string;
  /** `<input type="datetime-local">` 값 형식 (예: "2026-11-08T12:30") */
  weddingDateTime: string;
  groomName: string;
  brideName: string;
  groomOwn: ParentInfo;
  brideOwn: ParentInfo;
  groomFather: ParentInfo;
  groomMother: ParentInfo;
  brideFather: ParentInfo;
  brideMother: ParentInfo;
  /** 예식장 이름 (예: "그랜드 컨벤션센터") */
  venueName: string;
  /** 예식장 내 홀 이름 (예: "3층 그랜드홀") */
  venueHall: string;
  venueAddress: string;
  /** 층 안내 (예: "지하 1층 주차, 3층 예식") */
  venueFloor: string;
  /** 지하철 안내. 청첩장 상단 요약과 지도 근처 축약 표시에 같이 쓰인다(예전엔
   * 두 칸으로 나뉘어 있었는데, 사용자 요청으로 하나로 합쳤다 — 짧게 적는 걸 권장). */
  venueSubway: string;
  venueLat: number;
  venueLng: number;
  /** 지도 초기 확대 레벨 */
  venueMapZoom: number;
  /** 오시는 길 안내 문구. textarea의 실제 개행 문자를 `generateInvitation.ts`의 `br()`이 `<br />`로 바꾼다. */
  infoSubway: string;
  infoBus: string;
  infoParking: string;
  infoMeal: string;
  /** 연락처(전화번호). 계좌와 마찬가지로 전부 선택이며 git에 들어가지 않는다(`contactStore.ts`). */
  phones: Record<PhoneKey, string>;
}

export const PARENT_KEYS: ParentKey[] = [
  'groomOwn',
  'brideOwn',
  'groomFather',
  'groomMother',
  'brideFather',
  'brideMother',
];

export const PARENT_LABELS: Record<ParentKey, string> = {
  groomOwn: '신랑 본인',
  brideOwn: '신부 본인',
  groomFather: '신랑측 아버지',
  groomMother: '신랑측 어머니',
  brideFather: '신부측 아버지',
  brideMother: '신부측 어머니',
};

export const PHONE_KEYS: PhoneKey[] = [
  'groom',
  'bride',
  'groomFather',
  'groomMother',
  'brideFather',
  'brideMother',
];

export const PHONE_LABELS: Record<PhoneKey, string> = {
  groom: '신랑 본인',
  bride: '신부 본인',
  groomFather: '신랑측 아버지',
  groomMother: '신랑측 어머니',
  brideFather: '신부측 아버지',
  brideMother: '신부측 어머니',
};

function createEmptyParent(): ParentInfo {
  return {
    name: '',
    account: { bank: '', holder: '', accountNumber: '' },
  };
}

/** 미래의 가장 가까운 토요일(기본 약 6개월 뒤) 정오를 `datetime-local` 형식으로. */
function nextSaturdayLocal(daysAhead = 180): string {
  const d = new Date();
  d.setDate(d.getDate() + daysAhead);
  while (d.getDay() !== 6) d.setDate(d.getDate() + 1); // 토요일(6)까지 전진
  d.setHours(12, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 테스트용 자동입력 데이터. 랜딩의 "청첩장 만들기" 버튼을 2초 내 5번 눌러 발동되는
 * 테스트 모드에서만 쓰인다(일반 생성 흐름과 저장 값은 동일 — 별도 플래그로 DB를
 * 오염시키지 않는다). 대표 이미지/갤러리는 번들된 public/wedding-sample.jpg를 가리켜
 * 추가 업로드 없이 바로 발행까지 테스트할 수 있다(File이 null이라 runSubmit이
 * previewUrl을 그대로 재사용한다). 모든 값은 사용자가 그대로 수정할 수 있다.
 */
export function createTestInvitationFormData(): InvitationFormData {
  const groomName = '김민준';
  const brideName = '이서연';
  return {
    mainImage: null,
    mainImagePreviewUrl: '/wedding-sample.jpg',
    galleryImages: [{ id: 'test-gallery-1', file: null, previewUrl: '/wedding-sample.jpg' }],
    title: `${groomName} ♥ ${brideName}, 결혼합니다`,
    content: `신랑 ${groomName}, 신부 ${brideName}\n오랜 시간 서로를 바라보며 걸어온 두 사람이\n이제 하나의 이름으로 살아가려 합니다.\n저희의 새로운 시작을 축복해 주시면 감사하겠습니다.`,
    weddingDateTime: nextSaturdayLocal(),
    groomName,
    brideName,
    groomOwn: {
      name: groomName,
      account: { bank: '카카오뱅크', holder: groomName, accountNumber: '3333-01-1234567' },
    },
    brideOwn: {
      name: brideName,
      account: { bank: '국민은행', holder: brideName, accountNumber: '123456-78-901234' },
    },
    groomFather: {
      name: '김정호',
      account: { bank: '신한은행', holder: '김정호', accountNumber: '110-123-456789' },
    },
    groomMother: createEmptyParent(),
    brideFather: {
      name: '이상현',
      account: { bank: '우리은행', holder: '이상현', accountNumber: '1002-123-456789' },
    },
    brideMother: createEmptyParent(),
    venueName: '더채플앳논현',
    venueHall: '3층 그랜드홀',
    venueAddress: '서울특별시 강남구 논현로 549',
    venueFloor: '지하 1층 주차, 3층 예식',
    venueSubway: '7호선 학동역',
    venueLat: 37.5172,
    venueLng: 127.0286,
    venueMapZoom: 0,
    phones: {
      groom: '010-1234-5678',
      bride: '010-2345-6789',
      groomFather: '010-3456-7890',
      groomMother: '010-4567-8901',
      brideFather: '010-5678-9012',
      brideMother: '010-6789-0123',
    },
    infoSubway: '7호선 학동역 3번 출구에서 도보 5분이에요.',
    infoBus: '간선버스 146, 360 / 지선버스 3412',
    infoParking: '건물 지하 1~3층 주차 가능, 예식 3시간 무료예요.',
    infoMeal: '3층 뷔페 레스토랑에서 식사 안내해 드려요.',
  };
}

export function createEmptyInvitationFormData(): InvitationFormData {
  return {
    mainImage: null,
    mainImagePreviewUrl: null,
    galleryImages: [],
    title: '',
    content: '',
    weddingDateTime: '',
    groomName: '',
    brideName: '',
    groomOwn: createEmptyParent(),
    brideOwn: createEmptyParent(),
    groomFather: createEmptyParent(),
    groomMother: createEmptyParent(),
    brideFather: createEmptyParent(),
    brideMother: createEmptyParent(),
    venueName: '',
    venueHall: '',
    venueAddress: '',
    venueFloor: '',
    venueSubway: '',
    venueLat: 0,
    venueLng: 0,
    venueMapZoom: 0,
    phones: {
      groom: '',
      bride: '',
      groomFather: '',
      groomMother: '',
      brideFather: '',
      brideMother: '',
    },
    infoSubway: '',
    infoBus: '',
    infoParking: '',
    infoMeal: '',
  };
}
