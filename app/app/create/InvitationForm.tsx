'use client';

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  createEmptyInvitationFormData,
  createTestInvitationFormData,
  PARENT_KEYS,
  PARENT_LABELS,
  PHONE_KEYS,
  PHONE_LABELS,
  type InvitationFormData,
  type ParentInfo,
  type ParentKey,
  type PhoneKey,
} from './types';
import {
  isReadyToSubmit,
  toSummaryMessages,
  validateInvitationForm,
  type FieldErrors,
} from './validation';
import { GalleryUpload, MainImageUpload } from './ImageUploads';
import ParentAccountFields from './ParentAccountFields';
import { uploadImageFile } from './uploadImage';
import styles from './InvitationForm.module.css';

const REQUIRED_FIELD_COUNT = 8;

/** 톤 칩 — "제목"/"내용"을 두 분 성함이 들어간 기본 문구로 한 번에 채운다. 신랑·신부
 * 이름을 1단계에서 받으므로, 각 템플릿은 그 이름을 받아 자연스러운 청첩장 문구를
 * 만들어낸다. 이름 뒤 조사(와/과·이/가)는 이름 끝 글자에 따라 달라져 어색해지므로,
 * "신랑 OOO, 신부 OOO"처럼 조사 없이 성함을 놓는 형태로 통일했다. 톤을 바꾸면
 * 제목·내용이 그 톤의 템플릿으로 교체된다(사용자가 직접 고친 뒤에는 자동 교체 안 함). */
interface ToneTemplate {
  id: string;
  label: string;
  title: (groom: string, bride: string) => string;
  content: (groom: string, bride: string) => string;
}

function coupleLine(groom: string, bride: string): string {
  const g = groom.trim();
  const b = bride.trim();
  if (g && b) return `신랑 ${g}, 신부 ${b}`;
  if (g) return `신랑 ${g}`;
  if (b) return `신부 ${b}`;
  return '';
}

function heartLine(groom: string, bride: string): string {
  const g = groom.trim();
  const b = bride.trim();
  if (g && b) return `${g} ♥ ${b}`;
  return g || b;
}

const TONE_TEMPLATES: ToneTemplate[] = [
  {
    id: 'formal',
    label: '정중한 톤',
    title: (g, b) => {
      const h = heartLine(g, b);
      return h ? `${h}, 결혼합니다` : '저희, 결혼합니다';
    },
    content: (g, b) => {
      const line = coupleLine(g, b);
      return `${line ? `${line}\n` : ''}오랜 시간 서로를 바라보며 걸어온 두 사람이\n이제 하나의 이름으로 살아가려 합니다.\n저희의 새로운 시작을 축복해 주시면 감사하겠습니다.`;
    },
  },
  {
    id: 'warm',
    label: '따뜻한 톤',
    title: (g, b) => {
      const h = heartLine(g, b);
      return h ? `${h}, 우리 결혼해요` : '우리 결혼해요';
    },
    content: (g, b) => {
      const line = coupleLine(g, b);
      return `${line ? `${line}\n` : ''}함께한 시간 속에서 서로가 서로에게\n가장 좋은 사람이라는 걸 알았습니다.\n사랑하는 분들을 모시고 저희 두 사람의\n새로운 시작을 함께 나누고 싶습니다.`;
    },
  },
  {
    id: 'plain',
    label: '담백한 톤',
    title: (g, b) => {
      const h = heartLine(g, b);
      return h ? `${h}, 결혼합니다` : '결혼합니다';
    },
    content: (g, b) => {
      const line = coupleLine(g, b);
      return `${line ? `${line}\n` : ''}두 사람이 만나 한 가정을 이룹니다.\n바쁘시더라도 귀한 걸음 해주시어\n축복해 주시면 감사하겠습니다.`;
    },
  },
  {
    id: 'cheerful',
    label: '유쾌한 톤',
    title: (g, b) => {
      const h = heartLine(g, b);
      return h ? `${h}, 평생 함께하기로 했습니다` : '저희 둘, 평생 함께하기로 했습니다';
    },
    content: (g, b) => {
      const line = coupleLine(g, b);
      return `${line ? `${line}\n` : ''}다른 길을 걷던 두 사람이 만나\n같은 방향을 보기로 했습니다.\n오래오래 서로에게 좋은 사람이 되겠습니다.\n축하해 주세요!`;
    },
  },
];

const DEFAULT_TONE_ID = TONE_TEMPLATES[0].id;

function toneById(id: string): ToneTemplate {
  return TONE_TEMPLATES.find((tone) => tone.id === id) ?? TONE_TEMPLATES[0];
}

/** 카카오(다음) 우편번호 서비스 — https://postcode.map.kakao.com/guide
 * 별도 API key/도메인 등록 없이 쓸 수 있는 스크립트라 Kakao Maps JS SDK보다
 * 간단하다. 팝업으로 주소를 검색해 선택하면 예식장 주소 입력칸을 채운다.
 * CDN은 kakaocdn.net을 쓴다 — 카카오 공지에 따라 기존 t1.daumcdn.net 호스트가
 * 종료 예정이라, 동일 경로의 t1.kakaocdn.net으로 교체했다(2026-12). */
const DAUM_POSTCODE_SRC = '//t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';

interface DaumPostcodeResult {
  address: string;
  roadAddress: string;
  jibunAddress: string;
  buildingName?: string;
}

declare global {
  interface Window {
    daum?: {
      Postcode: new (options: { oncomplete: (data: DaumPostcodeResult) => void }) => {
        open: () => void;
      };
    };
  }
}

let daumPostcodeLoadPromise: Promise<void> | null = null;

/** 스크립트를 한 번만 불러온다 — 이미 불러왔거나(window.daum.Postcode 존재) 불러오는
 * 중이면 그 Promise를 재사용한다. */
function loadDaumPostcodeScript(): Promise<void> {
  if (typeof window !== 'undefined' && window.daum?.Postcode) return Promise.resolve();
  if (!daumPostcodeLoadPromise) {
    daumPostcodeLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = DAUM_POSTCODE_SRC;
      script.onload = () => resolve();
      script.onerror = () => {
        daumPostcodeLoadPromise = null; // 실패 시 다음 클릭에서 재시도할 수 있게 초기화
        reject(new Error('주소 검색 스크립트를 불러오지 못했습니다.'));
      };
      document.head.appendChild(script);
    });
  }
  return daumPostcodeLoadPromise;
}

/** 작성 중(사용자가 최소 1개 필드라도 채웠는지) 여부 — 뒤로가기 이탈 경고 발동 조건.
 * 테스트 자동입력도 값이 채워진 상태라 작성 중으로 본다. */
function isFormDirty(data: InvitationFormData): boolean {
  return Boolean(
    data.mainImage ||
    data.mainImagePreviewUrl ||
    data.galleryImages.length > 0 ||
    data.title.trim() ||
    data.content.trim() ||
    data.weddingDateTime ||
    data.groomName.trim() ||
    data.brideName.trim() ||
    data.venueName.trim() ||
    data.venueHall.trim() ||
    data.venueAddress.trim() ||
    data.venueFloor.trim() ||
    data.venueSubway.trim() ||
    data.venueLat ||
    data.venueLng ||
    data.infoSubway.trim() ||
    data.infoBus.trim() ||
    data.infoParking.trim() ||
    data.infoMeal.trim() ||
    PARENT_KEYS.some(
      (k) =>
        data[k].name.trim() ||
        data[k].account.bank.trim() ||
        data[k].account.holder.trim() ||
        data[k].account.accountNumber.trim(),
    ) ||
    PHONE_KEYS.some((k) => data.phones[k].trim()),
  );
}

function countCompletedRequiredFields(data: InvitationFormData): number {
  let count = 0;
  if (data.mainImage || data.mainImagePreviewUrl) count += 1;
  if (data.title.trim()) count += 1;
  if (data.content.trim()) count += 1;
  if (data.weddingDateTime) count += 1;
  if (data.groomName.trim()) count += 1;
  if (data.brideName.trim()) count += 1;
  if (data.venueName.trim()) count += 1;
  if (data.venueAddress.trim()) count += 1;
  return count;
}

/** 숫자 입력 필드(위도/경도)는 값이 비어 있으면 0으로 둔다 —
 * createEmptyInvitationFormData의 기본값과 같은 규약이며, 0은 "미입력"으로
 * 취급해 지도를 렌더링하지 않는다(원본 nerdkim 설계). 지도 확대 레벨은 폼에서
 * 안 받고 항상 기본값(generateInvitation.ts의 `venueMapZoom || 17`)을 쓴다. */
function parseOptionalNumber(raw: string): number {
  if (raw.trim() === '') return 0;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** 숫자만 남기고 010-1234-5678 형태(3-4-4)로 하이픈을 자동으로 붙인다 — 타이핑
 * 중간 자리수마다 적당히 끊어 보여준다(3자리까지는 그대로, 7자리까지는
 * 3-4, 11자리까지는 3-4-4). 11자리를 넘는 숫자는 자른다 — 휴대폰 번호가
 * 대상이라 그 이상은 입력 실수로 본다. */
function formatPhoneNumber(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
}

/** 리뷰 단계에서 "2026-11-08T12:30" 형태를 사람이 읽는 문장으로 바꾼다. */
function formatWeddingDateTime(raw: string): string {
  if (!raw) return '';
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return raw;
  const days = ['일', '월', '화', '수', '목', '금', '토'];
  const hour = date.getHours();
  const ampm = hour < 12 ? '오전' : '오후';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const minute = date.getMinutes();
  const mm = minute === 0 ? '' : ` ${String(minute).padStart(2, '0')}분`;
  return `${date.getFullYear()}. ${date.getMonth() + 1}. ${date.getDate()} (${days[date.getDay()]}) ${ampm} ${h12}시${mm}`;
}

/** 아이콘은 전부 장식용(aria-hidden)이며 ImageUploads.tsx의 기존 라인아이콘
 * 컨벤션(currentColor, strokeWidth 1.5, 24x24 viewBox)을 그대로 따른다. */
function CalendarIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 9.5h17M8 3v3.5M16 3v3.5" strokeLinecap="round" />
    </svg>
  );
}

function VenueIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path d="M12 21s7-6.6 7-12a7 7 0 1 0-14 0c0 5.4 7 12 7 12Z" />
      <circle cx="12" cy="9" r="2.5" />
    </svg>
  );
}

function SubwayIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="5" y="3.5" width="14" height="13" rx="4" />
      <path d="M5 12.5h14M9 20l-2 2M15 20l2 2" strokeLinecap="round" />
      <circle cx="9" cy="14.2" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="15" cy="14.2" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

function BusIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="4" y="4" width="16" height="13" rx="2.5" />
      <path d="M4 11h16M7 20v-1M17 20v-1" strokeLinecap="round" />
      <circle cx="8" cy="14" r="0.8" fill="currentColor" stroke="none" />
      <circle cx="16" cy="14" r="0.8" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ParkingIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <path d="M9.5 16V8h3a2.5 2.5 0 0 1 0 5h-3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MealIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <path
        d="M7 3v7a2 2 0 0 0 4 0V3M9 10v11M17 3c-1.7 0-3 2-3 5s1.3 5 3 5v8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden="true"
    >
      <path d="M5 12.5 10 17.5 19 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 위저드 단계 정의 — 순서가 그대로 화면 순서다. 인증 게이트(page.tsx)를 통과한 뒤
 * 1단계가 신랑·신부 이름이고, 그 이름으로 이후 단계의 일부 필드가 자동 채워진다. */
type StepId =
  'names' | 'photos' | 'intro' | 'schedule' | 'venue' | 'accounts' | 'contacts' | 'review';

interface StepDef {
  id: StepId;
  label: string;
  title: string;
  description?: string;
  /** 필수 단계인지(진행 바/완료 집계용). 선택 단계는 비우면 통과. */
  required: boolean;
}

const STEPS: StepDef[] = [
  {
    id: 'names',
    label: '이름',
    title: '신랑 · 신부 이름',
    description:
      '청첩장에 들어갈 두 분의 성함이에요. 입력하면 제목·인사말·계좌 예금주를 자동으로 채워드려요(모두 바꿀 수 있어요).',
    required: true,
  },
  {
    id: 'photos',
    label: '사진',
    title: '대표 이미지 · 갤러리',
    description: '청첩장 상단에 크게 보여줄 대표 사진 1장은 필수, 갤러리 사진은 선택이에요.',
    required: true,
  },
  {
    id: 'intro',
    label: '소개',
    title: '청첩장 소개',
    description: '톤을 고르면 제목과 인사말이 채워져요. 마음에 들게 자유롭게 고쳐주세요.',
    required: true,
  },
  { id: 'schedule', label: '일정', title: '예식 일정', required: true },
  {
    id: 'venue',
    label: '예식장',
    title: '예식장 · 오시는 길',
    description: '예식장 이름과 주소는 필수, 나머지 안내는 선택이에요.',
    required: true,
  },
  {
    id: 'accounts',
    label: '마음',
    title: '마음 전하실 곳',
    description: '계좌 정보는 선택이에요. 입력을 시작하면 그 한 세트는 네 칸을 모두 채워주세요.',
    required: false,
  },
  {
    id: 'contacts',
    label: '연락처',
    title: '연락처',
    description: '하객이 전화로 연락드릴 수 있게 남겨두는 번호예요. 전부 선택이에요.',
    required: false,
  },
  {
    id: 'review',
    label: '발행',
    title: '미리보기 · 발행',
    description: '입력한 내용을 확인하고 미리보기로 넘어가 발행할 수 있어요.',
    required: false,
  },
];

/** 각 단계가 검사하는 최상위 필드 키(검증 범위 한정용). accounts는 부모 계좌
 * 그룹 전체를 검사하므로 별도 처리한다. */
const STEP_FIELD_KEYS: Partial<Record<StepId, (keyof FieldErrors)[]>> = {
  names: ['groomName', 'brideName'],
  photos: ['mainImage'],
  intro: ['title', 'content'],
  schedule: ['weddingDateTime'],
  venue: ['venueName', 'venueAddress'],
  accounts: ['groomOwn', 'brideOwn', 'groomFather', 'groomMother', 'brideFather', 'brideMother'],
};

/** 한 단계에 해당하는 오류만 추려낸다(전체 검증 결과에서). */
function errorsForStep(all: FieldErrors, id: StepId): FieldErrors {
  const keys = STEP_FIELD_KEYS[id];
  if (!keys) return {};
  const picked: FieldErrors = {};
  for (const key of keys) {
    const value = all[key];
    if (value !== undefined) {
      // FieldErrors 값은 string | ParentFieldErrors 혼합이라 키별로 그대로 옮긴다.
      (picked[key] as FieldErrors[typeof key]) = value;
    }
  }
  return picked;
}

function stepIsComplete(data: InvitationFormData, id: StepId): boolean {
  switch (id) {
    case 'names':
      return Boolean(data.groomName.trim() && data.brideName.trim());
    case 'photos':
      return Boolean(data.mainImage || data.mainImagePreviewUrl);
    case 'intro':
      return Boolean(data.title.trim() && data.content.trim());
    case 'schedule':
      return Boolean(data.weddingDateTime);
    case 'venue':
      return Boolean(data.venueName.trim() && data.venueAddress.trim());
    default:
      return true; // 선택 단계
  }
}

function Field({
  id,
  label,
  value,
  onChange,
  placeholder,
  error,
  showError,
  help,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  error?: string;
  showError?: boolean;
  help?: ReactNode;
}) {
  const invalid = Boolean(showError && error);
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {help && <p className={styles.fieldHelp}>{help}</p>}
      <input
        id={id}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={styles.input}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
      />
      {invalid && (
        <p id={`${id}-error`} className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

interface InvitationFormProps {
  /**
   * 필수 항목이 모두 채워진 상태로 제출됐을 때 호출된다. 이 시점의 폼
   * 상태(File 객체·blob 미리보기 URL 포함)를 그대로 넘긴다 — 실제 화면
   * 전환(미리보기 표시)은 호출하는 쪽(page.tsx)의 책임이다.
   */
  onSubmitSuccess: (data: InvitationFormData) => void;
  /** 수정 모드에서 기존 청첩장 데이터로 폼을 미리 채운다. 생략하면 빈 폼(생성). */
  initialData?: InvitationFormData;
  /** 'create'(기본): 신규 생성 — 이름 입력 시 자동채움 동작. 'edit': 기존 값을 그대로
   * 보여주고 자동채움은 적용하지 않는다. */
  mode?: 'create' | 'edit';
  /** 작성 중 여부가 바뀔 때 알린다(생성 흐름의 이탈 경고 가드가 구독). */
  onDirtyChange?: (dirty: boolean) => void;
}

export default function InvitationForm({
  onSubmitSuccess,
  initialData,
  mode = 'create',
  onDirtyChange,
}: InvitationFormProps) {
  // 신규 생성 흐름에서만 이름 기반 자동채움을 적용한다(수정 모드는 기존 값 보존).
  const prefillMode = mode === 'create';

  const [formData, setFormData] = useState<InvitationFormData>(
    () => initialData ?? createEmptyInvitationFormData(),
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [maxVisited, setMaxVisited] = useState(0);
  // 단계별로 "다음을 눌러 검증을 시도했는가" — 이게 true인 단계에서만 인라인 오류를 보여준다.
  const [attempted, setAttempted] = useState<Record<string, boolean>>({});
  const [attemptTick, setAttemptTick] = useState(0);
  const [activeToneId, setActiveToneId] = useState(DEFAULT_TONE_ID);
  // 자동채움 대상 필드를 사용자가 직접 고쳤는지. 고친 뒤에는 이름이 바뀌어도 덮어쓰지 않는다.
  const [touched, setTouched] = useState({
    title: false,
    content: false,
    groomOwnName: false,
    brideOwnName: false,
  });
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [addressSearchError, setAddressSearchError] = useState<string | null>(null);
  // 테스트 자동입력(개발용) — 위저드 상단 "$ build invitation" 라벨 5연타로 발동, 토스트 안내.
  const [testToast, setTestToast] = useState(false);
  const testClickTimesRef = useRef<number[]>([]);

  const summaryRef = useRef<HTMLDivElement>(null);
  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const formDataRef = useRef(formData);
  const touchedRef = useRef(touched);
  const activeToneRef = useRef(activeToneId);

  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);
  useEffect(() => {
    touchedRef.current = touched;
  }, [touched]);
  useEffect(() => {
    activeToneRef.current = activeToneId;
  }, [activeToneId]);

  // 언마운트 시 생성해 둔 blob 미리보기 URL을 정리한다.
  useEffect(() => {
    return () => {
      const current = formDataRef.current;
      if (current.mainImagePreviewUrl) URL.revokeObjectURL(current.mainImagePreviewUrl);
      current.galleryImages.forEach((image) => URL.revokeObjectURL(image.previewUrl));
    };
  }, []);

  const step = STEPS[stepIndex];
  const allErrors = validateInvitationForm(formData);
  const readyToSubmit = isReadyToSubmit(formData);
  const dirty = isFormDirty(formData);

  // 작성 중 여부를 상위(이탈 경고 가드)에 알린다. 파생값 변화에만 반응한다.
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  // 테스트 자동입력 토스트 자동 닫힘(닫기는 타이머 콜백에서만 setState).
  useEffect(() => {
    if (!testToast) return;
    const timer = setTimeout(() => setTestToast(false), 4500);
    return () => clearTimeout(timer);
  }, [testToast]);

  /** "$ build invitation" 라벨을 2초 내 5번 누르면 현재 폼을 테스트 데이터로 채운다(생성 모드 전용).
   * 인증은 이미 통과한 상태라 게이트 상호작용이 없다. 주입값은 모두 editable 기본값이다. */
  function handleTestTrigger() {
    if (!prefillMode) return;
    const now = Date.now();
    const times = testClickTimesRef.current.filter((t) => now - t < 2000);
    times.push(now);
    testClickTimesRef.current = times;
    if (times.length >= 5) {
      testClickTimesRef.current = [];
      setFormData(createTestInvitationFormData());
      setTouched({ title: false, content: false, groomOwnName: false, brideOwnName: false });
      setActiveToneId(DEFAULT_TONE_ID);
      setTestToast(true);
    }
  }
  const completedRequiredSteps = STEPS.filter(
    (s) => s.required && stepIsComplete(formData, s.id),
  ).length;
  const requiredStepCount = STEPS.filter((s) => s.required).length;

  const showFieldErrors = attempted[step.id] === true;
  const currentStepErrors = errorsForStep(allErrors, step.id);
  const currentSummaryMessages = showFieldErrors ? toSummaryMessages(currentStepErrors) : [];
  const hasVisibleErrors = currentSummaryMessages.length > 0;

  // 검증 실패로 막혔을 때(attemptTick 증가) 오류 요약으로 포커스를 옮긴다.
  useEffect(() => {
    if (attemptTick > 0 && summaryRef.current) summaryRef.current.focus();
  }, [attemptTick]);

  // 단계가 바뀌면 단계 제목으로 포커스를 옮기고 위로 스크롤한다(스크린리더/키보드 흐름).
  useEffect(() => {
    if (stepHeadingRef.current) stepHeadingRef.current.focus();
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
    // stepIndex가 바뀔 때만 실행한다(ref는 안정적이라 의존성에 넣지 않는다).
  }, [stepIndex]);

  function markTouched(key: keyof typeof touched) {
    setTouched((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }

  /** 1단계 이름 입력 — 자동채움 대상 중 "아직 사용자가 안 고친" 필드만 함께 갱신한다. */
  function handleNameChange(which: 'groomName' | 'brideName', value: string) {
    setFormData((prev) => {
      const nextGroom = which === 'groomName' ? value : prev.groomName;
      const nextBride = which === 'brideName' ? value : prev.brideName;
      const base: InvitationFormData = { ...prev, groomName: nextGroom, brideName: nextBride };
      if (!prefillMode) return base;
      const tone = toneById(activeToneRef.current);
      const t = touchedRef.current;
      if (!t.title) base.title = tone.title(nextGroom, nextBride);
      if (!t.content) base.content = tone.content(nextGroom, nextBride);
      if (!t.groomOwnName) base.groomOwn = { ...base.groomOwn, name: nextGroom.trim() };
      if (!t.brideOwnName) base.brideOwn = { ...base.brideOwn, name: nextBride.trim() };
      return base;
    });
  }

  /** 톤 칩 선택 — 제목·내용을 그 톤의 템플릿(현재 이름 반영)으로 교체하고, 두 필드의
   * "사용자 수정" 플래그를 해제한다(이후 이름이 바뀌면 다시 자동 반영되도록). */
  function handleToneSelect(toneId: string) {
    const tone = toneById(toneId);
    setActiveToneId(toneId);
    setFormData((prev) => ({
      ...prev,
      title: tone.title(prev.groomName, prev.brideName),
      content: tone.content(prev.groomName, prev.brideName),
    }));
    setTouched((prev) => ({ ...prev, title: false, content: false }));
  }

  function handleMainImageSelect(file: File | null) {
    setFormData((prev) => {
      if (prev.mainImagePreviewUrl) URL.revokeObjectURL(prev.mainImagePreviewUrl);
      if (!file) {
        return { ...prev, mainImage: null, mainImagePreviewUrl: null };
      }
      return { ...prev, mainImage: file, mainImagePreviewUrl: URL.createObjectURL(file) };
    });
  }

  function handleGalleryAdd(files: File[]) {
    setFormData((prev) => {
      const additions = files.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      }));
      return { ...prev, galleryImages: [...prev.galleryImages, ...additions] };
    });
  }

  function handleGalleryRemove(id: string) {
    setFormData((prev) => {
      const target = prev.galleryImages.find((image) => image.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return { ...prev, galleryImages: prev.galleryImages.filter((image) => image.id !== id) };
    });
  }

  function updateField<K extends keyof InvitationFormData>(key: K, value: InvitationFormData[K]) {
    setFormData((prev) => ({ ...prev, [key]: value }));
  }

  function handleTitleChange(value: string) {
    if (prefillMode) markTouched('title');
    updateField('title', value);
  }

  function handleContentChange(value: string) {
    if (prefillMode) markTouched('content');
    updateField('content', value);
  }

  function updateParent(key: ParentKey, next: ParentInfo) {
    // 자동채움 대상(신랑/신부 본인 성함)을 사용자가 직접 고치면 이후 이름 동기화를 멈춘다.
    if (prefillMode && (key === 'groomOwn' || key === 'brideOwn')) {
      const prevName = formDataRef.current[key].name;
      if (next.name !== prevName) {
        markTouched(key === 'groomOwn' ? 'groomOwnName' : 'brideOwnName');
      }
    }
    setFormData((prev) => ({ ...prev, [key]: next }));
  }

  function updatePhone(key: PhoneKey, value: string) {
    setFormData((prev) => ({
      ...prev,
      phones: { ...prev.phones, [key]: formatPhoneNumber(value) },
    }));
  }

  async function handleAddressSearch() {
    setAddressSearchError(null);
    try {
      await loadDaumPostcodeScript();
      new window.daum!.Postcode({
        oncomplete: (data) => {
          const base = data.roadAddress || data.jibunAddress || data.address;
          const address = data.buildingName ? `${base} (${data.buildingName})` : base;
          updateField('venueAddress', address);
        },
      }).open();
    } catch (error) {
      console.error('주소 검색 스크립트 로드 실패', error);
      setAddressSearchError(
        '주소 검색을 불러오지 못했어요. 잠시 후 다시 시도하거나 직접 입력해주세요.',
      );
    }
  }

  function goToStep(index: number) {
    if (index < 0 || index >= STEPS.length) return;
    setStepIndex(index);
    setMaxVisited((prev) => Math.max(prev, index));
  }

  function goNext() {
    const stepErrors = errorsForStep(validateInvitationForm(formData), step.id);
    if (Object.keys(stepErrors).length > 0) {
      setAttempted((prev) => ({ ...prev, [step.id]: true }));
      setAttemptTick((tick) => tick + 1);
      return;
    }
    goToStep(stepIndex + 1);
  }

  function goPrev() {
    goToStep(stepIndex - 1);
  }

  async function runSubmit() {
    // 리뷰 단계에서만 호출된다. 혹시 남은 필수 미완 단계가 있으면 그 단계로 보낸다.
    if (Object.keys(validateInvitationForm(formData)).length !== 0) {
      const firstBad = STEPS.find((s) => Object.keys(errorsForStep(allErrors, s.id)).length > 0);
      if (firstBad) {
        setAttempted((prev) => ({ ...prev, [firstBad.id]: true }));
        goToStep(STEPS.indexOf(firstBad));
        setAttemptTick((tick) => tick + 1);
      }
      return;
    }
    if (!formData.mainImage && !formData.mainImagePreviewUrl) return;

    setUploadError(null);
    setUploading(true);
    try {
      // 대표 이미지 + 갤러리 이미지를 R2에 업로드하고 그 공개 URL로 미리보기 URL을
      // 교체한다 — 이후 미리보기(InvitationPreview)는 blob URL이 아니라 이 R2 URL을 쓴다.
      // 수정 모드에서 새로 고르지 않은 이미지는 File이 없고 previewUrl이 이미 공개 URL이므로
      // 재업로드하지 않고 그대로 재사용한다.
      const [mainImageUrl, galleryUrls] = await Promise.all([
        formData.mainImage
          ? uploadImageFile(formData.mainImage)
          : Promise.resolve(formData.mainImagePreviewUrl as string),
        Promise.all(
          formData.galleryImages.map((image) =>
            image.file ? uploadImageFile(image.file) : Promise.resolve(image.previewUrl),
          ),
        ),
      ]);

      // blob URL만 정리한다(기존 R2 공개 URL은 revoke 대상이 아니며 no-op).
      if (formData.mainImage && formData.mainImagePreviewUrl) {
        URL.revokeObjectURL(formData.mainImagePreviewUrl);
      }
      formData.galleryImages.forEach((image) => {
        if (image.file) URL.revokeObjectURL(image.previewUrl);
      });

      const uploaded: InvitationFormData = {
        ...formData,
        mainImagePreviewUrl: mainImageUrl,
        galleryImages: formData.galleryImages.map((image, index) => ({
          ...image,
          previewUrl: galleryUrls[index],
        })),
      };

      setFormData(uploaded);
      onSubmitSuccess(uploaded);
    } catch (error) {
      console.error('이미지 업로드 실패', error);
      setUploadError('이미지 업로드에 실패했어요. 잠시 후 다시 시도해주세요.');
    } finally {
      setUploading(false);
    }
  }

  function handleFormSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step.id === 'review') {
      void runSubmit();
    } else {
      // Enter 키로 제출됐을 때도 다음 단계로 넘어가는 흐름으로 통일한다.
      goNext();
    }
  }

  return (
    <main className={styles.page}>
      {testToast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            top: 16,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1000,
            maxWidth: 'calc(100vw - 32px)',
            padding: '12px 18px',
            borderRadius: 12,
            background: 'rgba(20, 22, 28, 0.96)',
            color: '#eafff0',
            border: '1px solid rgba(160, 230, 120, 0.5)',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.45)',
            fontSize: 14,
            fontWeight: 600,
            letterSpacing: '-0.01em',
          }}
        >
          테스트 데이터가 자동 입력되었습니다
        </div>
      )}
      <div className={styles.container}>
        <header className={styles.header}>
          {/* 생성 모드에서는 이 라벨이 테스트 자동입력 트리거(5연타)다. 평소엔 라벨처럼 보인다. */}
          {prefillMode ? (
            <button
              type="button"
              className={`${styles.eyebrow} ${styles.eyebrowTrigger}`}
              onClick={handleTestTrigger}
            >
              $ build invitation
            </button>
          ) : (
            <p className={styles.eyebrow}>$ build invitation</p>
          )}
          <h1 className={styles.title}>
            {mode === 'edit' ? '청첩장을 수정할게요' : '두 분의 이야기를 담아주세요'}
          </h1>
          <p className={styles.subtitle}>
            한 단계씩 채워가면 청첩장 미리보기로 이어져요. 선택 항목은 비워두셔도 괜찮아요.
          </p>
        </header>

        <nav className={styles.stepbar} aria-label="청첩장 작성 단계">
          <p className={styles.stepbarMeta}>
            <span className={styles.stepbarMetaNum}>{stepIndex + 1}</span>
            <span className={styles.stepbarMetaTotal}> / {STEPS.length}단계</span>
            <span className={styles.stepbarMetaDot} aria-hidden="true">
              ·
            </span>
            <span className={styles.stepbarMetaTitle}>{step.title}</span>
          </p>
          <ol className={styles.steplist}>
            {STEPS.map((s, index) => {
              const complete = s.required && stepIsComplete(formData, s.id);
              const isCurrent = index === stepIndex;
              const reachable = index <= maxVisited;
              const requiredTodo = s.required && !complete && !isCurrent && reachable;
              const dotClass = [
                styles.stepDot,
                isCurrent ? styles.stepDotCurrent : '',
                complete ? styles.stepDotComplete : '',
                requiredTodo ? styles.stepDotTodo : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <li key={s.id} className={styles.stepItem}>
                  <button
                    type="button"
                    className={dotClass}
                    onClick={() => goToStep(index)}
                    disabled={!reachable}
                    aria-current={isCurrent ? 'step' : undefined}
                    aria-label={`${index + 1}단계 ${s.title}${complete ? ' (완료)' : ''}`}
                  >
                    {complete && !isCurrent ? <CheckIcon /> : index + 1}
                  </button>
                  <span
                    className={`${styles.stepItemLabel} ${
                      isCurrent ? styles.stepItemLabelCurrent : ''
                    }`}
                  >
                    {s.label}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className={styles.stepProgressTrack} aria-hidden="true">
            <div
              className={styles.stepProgressFill}
              style={{ width: `${(completedRequiredSteps / requiredStepCount) * 100}%` }}
            />
          </div>
        </nav>

        <form onSubmit={handleFormSubmit} noValidate className={styles.form}>
          {showFieldErrors && hasVisibleErrors && (
            <div ref={summaryRef} role="alert" tabIndex={-1} className={styles.errorSummary}>
              <h2 className={styles.errorSummaryTitle}>이 단계에서 확인할 내용이 있어요</h2>
              <ul className={styles.errorSummaryList}>
                {currentSummaryMessages.map((message) => (
                  <li key={message}>{message}</li>
                ))}
              </ul>
            </div>
          )}

          <section className={`${styles.section} ${styles.stepPanel}`} key={step.id}>
            <div className={styles.sectionHeading}>
              <div className={styles.sectionHeadingRow}>
                <h2 className={styles.sectionTitle} ref={stepHeadingRef} tabIndex={-1}>
                  {step.title}
                </h2>
              </div>
              {step.description && <p className={styles.sectionDescription}>{step.description}</p>}
            </div>

            {step.id === 'names' && (
              <div className={styles.coupleRow}>
                <Field
                  id="groomName"
                  label="신랑 성함"
                  value={formData.groomName}
                  onChange={(value) => handleNameChange('groomName', value)}
                  placeholder="예: 홍길동"
                  error={allErrors.groomName}
                  showError={showFieldErrors}
                />
                <Field
                  id="brideName"
                  label="신부 성함"
                  value={formData.brideName}
                  onChange={(value) => handleNameChange('brideName', value)}
                  placeholder="예: 김영희"
                  error={allErrors.brideName}
                  showError={showFieldErrors}
                />
              </div>
            )}

            {step.id === 'photos' && (
              <>
                <div className={styles.field}>
                  <span className={styles.label}>대표 이미지</span>
                  <p className={styles.fieldHelp}>청첩장 상단에 크게 보여줄 사진 1장</p>
                  <MainImageUpload
                    previewUrl={formData.mainImagePreviewUrl}
                    error={showFieldErrors ? allErrors.mainImage : undefined}
                    onSelect={handleMainImageSelect}
                  />
                </div>
                <div className={styles.field}>
                  <span className={styles.label}>갤러리 (선택)</span>
                  <p className={styles.fieldHelp}>
                    본문 사이사이 보여줄 사진, 여러 장 선택할 수 있어요.
                  </p>
                  <GalleryUpload
                    images={formData.galleryImages}
                    onAdd={handleGalleryAdd}
                    onRemove={handleGalleryRemove}
                  />
                </div>
              </>
            )}

            {step.id === 'intro' && (
              <>
                <div className={styles.presetRow}>
                  <span className={styles.presetRowLabel}>
                    톤을 고르면 제목·인사말이 채워져요 (고른 뒤 자유롭게 수정 가능)
                  </span>
                  <div className={styles.presetButtonList} role="group" aria-label="인사말 톤 선택">
                    {TONE_TEMPLATES.map((tone) => (
                      <button
                        key={tone.id}
                        type="button"
                        className={`${styles.presetButton} ${
                          activeToneId === tone.id ? styles.presetButtonActive : ''
                        }`}
                        aria-pressed={activeToneId === tone.id}
                        onClick={() => handleToneSelect(tone.id)}
                      >
                        {tone.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.field}>
                  <label htmlFor="title" className={styles.label}>
                    제목
                  </label>
                  <input
                    id="title"
                    type="text"
                    value={formData.title}
                    onChange={(event) => handleTitleChange(event.target.value)}
                    placeholder="예: 저희 결혼합니다"
                    className={styles.input}
                    aria-invalid={Boolean(showFieldErrors && allErrors.title)}
                    aria-describedby={
                      showFieldErrors && allErrors.title ? 'title-error' : undefined
                    }
                  />
                  {showFieldErrors && allErrors.title && (
                    <p id="title-error" className={styles.fieldError} role="alert">
                      {allErrors.title}
                    </p>
                  )}
                </div>

                <div className={styles.field}>
                  <label htmlFor="content" className={styles.label}>
                    내용
                  </label>
                  <textarea
                    id="content"
                    value={formData.content}
                    onChange={(event) => handleContentChange(event.target.value)}
                    placeholder="두 사람이 만나온 이야기, 하객분들께 전하고 싶은 인사말을 적어주세요."
                    className={styles.textarea}
                    rows={6}
                    aria-invalid={Boolean(showFieldErrors && allErrors.content)}
                    aria-describedby={
                      showFieldErrors && allErrors.content ? 'content-error' : undefined
                    }
                  />
                  {showFieldErrors && allErrors.content && (
                    <p id="content-error" className={styles.fieldError} role="alert">
                      {allErrors.content}
                    </p>
                  )}
                </div>
              </>
            )}

            {step.id === 'schedule' && (
              <div className={styles.field}>
                <label htmlFor="weddingDateTime" className={styles.label}>
                  예식 날짜 및 시간
                </label>
                <div className={styles.dateTimeField}>
                  <span className={styles.dateTimeIcon} aria-hidden="true">
                    <CalendarIcon />
                  </span>
                  <input
                    id="weddingDateTime"
                    type="datetime-local"
                    value={formData.weddingDateTime}
                    onChange={(event) => updateField('weddingDateTime', event.target.value)}
                    className={styles.input}
                    aria-invalid={Boolean(showFieldErrors && allErrors.weddingDateTime)}
                    aria-describedby={
                      showFieldErrors && allErrors.weddingDateTime
                        ? 'weddingDateTime-error'
                        : undefined
                    }
                  />
                </div>
                {showFieldErrors && allErrors.weddingDateTime && (
                  <p id="weddingDateTime-error" className={styles.fieldError} role="alert">
                    {allErrors.weddingDateTime}
                  </p>
                )}
              </div>
            )}

            {step.id === 'venue' && (
              <>
                <div className={styles.field}>
                  <label htmlFor="venueName" className={styles.label}>
                    예식장 이름
                  </label>
                  <input
                    id="venueName"
                    type="text"
                    value={formData.venueName}
                    onChange={(event) => updateField('venueName', event.target.value)}
                    placeholder="예: 그랜드 컨벤션센터"
                    className={styles.input}
                    aria-invalid={Boolean(showFieldErrors && allErrors.venueName)}
                    aria-describedby={
                      showFieldErrors && allErrors.venueName ? 'venueName-error' : undefined
                    }
                  />
                  {showFieldErrors && allErrors.venueName && (
                    <p id="venueName-error" className={styles.fieldError} role="alert">
                      {allErrors.venueName}
                    </p>
                  )}
                </div>

                <div className={styles.coupleRow}>
                  <div className={styles.field}>
                    <label htmlFor="venueHall" className={styles.label}>
                      홀 이름
                    </label>
                    <input
                      id="venueHall"
                      type="text"
                      value={formData.venueHall}
                      onChange={(event) => updateField('venueHall', event.target.value)}
                      placeholder="예: 3층 그랜드홀"
                      className={styles.input}
                    />
                  </div>

                  <div className={styles.field}>
                    <label htmlFor="venueFloor" className={styles.label}>
                      층 안내
                    </label>
                    <input
                      id="venueFloor"
                      type="text"
                      value={formData.venueFloor}
                      onChange={(event) => updateField('venueFloor', event.target.value)}
                      placeholder="예: 지하 1층 주차, 3층 예식"
                      className={styles.input}
                    />
                  </div>
                </div>

                <div className={styles.field}>
                  <label htmlFor="venueAddress" className={styles.label}>
                    예식장 주소
                  </label>
                  <div className={styles.addressRow}>
                    <input
                      id="venueAddress"
                      type="text"
                      value={formData.venueAddress}
                      onChange={(event) => updateField('venueAddress', event.target.value)}
                      placeholder="예: 서울특별시 강남구 테헤란로 000"
                      className={styles.input}
                      aria-invalid={Boolean(showFieldErrors && allErrors.venueAddress)}
                      aria-describedby={
                        showFieldErrors && allErrors.venueAddress ? 'venueAddress-error' : undefined
                      }
                    />
                    <button
                      type="button"
                      onClick={handleAddressSearch}
                      className={styles.addressSearchButton}
                    >
                      주소 검색
                    </button>
                  </div>
                  {addressSearchError && (
                    <p className={styles.fieldError} role="alert">
                      {addressSearchError}
                    </p>
                  )}
                  {showFieldErrors && allErrors.venueAddress && (
                    <p id="venueAddress-error" className={styles.fieldError} role="alert">
                      {allErrors.venueAddress}
                    </p>
                  )}
                </div>

                <div className={styles.field}>
                  <label htmlFor="venueSubway" className={styles.label}>
                    지하철 안내 (예식장 최인접역)
                  </label>
                  <p className={styles.fieldHelp}>
                    청첩장 상단 요약과 지도 근처에 함께 노출돼요. 짧게 적어주세요. 하객 대상 상세
                    대중교통 안내는 아래 &ldquo;오시는 길 안내&rdquo;에 따로 입력해요.
                  </p>
                  <input
                    id="venueSubway"
                    type="text"
                    value={formData.venueSubway}
                    onChange={(event) => updateField('venueSubway', event.target.value)}
                    placeholder="예: 2호선 강남역"
                    className={styles.input}
                  />
                </div>

                <details className={styles.disclosure}>
                  <summary className={styles.disclosureSummary}>지도 좌표 입력 (선택)</summary>
                  <div className={styles.disclosureBody}>
                    <p className={styles.fieldHelp}>
                      비워두면 지도 없이 주소/지하철 안내 텍스트만 보여줘요. 입력하려면 두 칸을 모두
                      채워주세요 — 확대 레벨은 적당한 기본값으로 자동 설정돼요.
                    </p>
                    <div className={styles.venueMapRow}>
                      <div className={styles.field}>
                        <label htmlFor="venueLat" className={styles.label}>
                          위도
                        </label>
                        <input
                          id="venueLat"
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={formData.venueLat === 0 ? '' : formData.venueLat}
                          onChange={(event) =>
                            updateField('venueLat', parseOptionalNumber(event.target.value))
                          }
                          placeholder="예: 37.4979"
                          className={styles.input}
                        />
                      </div>
                      <div className={styles.field}>
                        <label htmlFor="venueLng" className={styles.label}>
                          경도
                        </label>
                        <input
                          id="venueLng"
                          type="number"
                          step="any"
                          inputMode="decimal"
                          value={formData.venueLng === 0 ? '' : formData.venueLng}
                          onChange={(event) =>
                            updateField('venueLng', parseOptionalNumber(event.target.value))
                          }
                          placeholder="예: 127.0276"
                          className={styles.input}
                        />
                      </div>
                    </div>
                  </div>
                </details>

                <div className={styles.routeIntro}>
                  <div className={styles.sectionHeadingRow}>
                    <span
                      className={styles.sectionIcon}
                      style={{ '--color-accent': 'var(--color-accent-route)' } as CSSProperties}
                      aria-hidden="true"
                    >
                      <VenueIcon />
                    </span>
                    <h3 className={styles.subheadTitle}>오시는 길 안내 (선택)</h3>
                  </div>
                  <p className={styles.fieldHelp}>
                    하객들에게 보여줄 대중교통·주차·식사 안내 문구예요. 여러 줄로 나눠 적으면 그대로
                    줄바꿈돼요.
                  </p>
                </div>

                <div className={styles.routeGrid}>
                  <div className={styles.routeCard}>
                    <label htmlFor="infoSubway" className={styles.routeCardLabel}>
                      <SubwayIcon />
                      지하철
                    </label>
                    <textarea
                      id="infoSubway"
                      value={formData.infoSubway}
                      onChange={(event) => updateField('infoSubway', event.target.value)}
                      placeholder={'예: 2호선 강남역 3번 출구\n도보 5분 거리예요.'}
                      className={styles.textarea}
                      rows={3}
                    />
                  </div>

                  <div className={styles.routeCard}>
                    <label htmlFor="infoBus" className={styles.routeCardLabel}>
                      <BusIcon />
                      버스
                    </label>
                    <textarea
                      id="infoBus"
                      value={formData.infoBus}
                      onChange={(event) => updateField('infoBus', event.target.value)}
                      placeholder={'예: 간선버스 146, 360\n지선버스 3412'}
                      className={styles.textarea}
                      rows={3}
                    />
                  </div>

                  <div className={styles.routeCard}>
                    <label htmlFor="infoParking" className={styles.routeCardLabel}>
                      <ParkingIcon />
                      주차
                    </label>
                    <textarea
                      id="infoParking"
                      value={formData.infoParking}
                      onChange={(event) => updateField('infoParking', event.target.value)}
                      placeholder={'예: 건물 지하 1~3층 주차 가능\n예식 3시간 무료'}
                      className={styles.textarea}
                      rows={3}
                    />
                  </div>

                  <div className={styles.routeCard}>
                    <label htmlFor="infoMeal" className={styles.routeCardLabel}>
                      <MealIcon />
                      식사
                    </label>
                    <textarea
                      id="infoMeal"
                      value={formData.infoMeal}
                      onChange={(event) => updateField('infoMeal', event.target.value)}
                      placeholder={'예: 3층 뷔페 레스토랑\n식사 시간 11:30~14:30'}
                      className={styles.textarea}
                      rows={3}
                    />
                  </div>
                </div>
              </>
            )}

            {step.id === 'accounts' && (
              <>
                <div className={styles.parentGroup}>
                  <h3 className={`${styles.parentGroupTitle} ${styles.parentGroupTitleGroom}`}>
                    신랑측
                  </h3>
                  <div className={styles.parentGrid}>
                    {(['groomOwn', 'groomFather', 'groomMother'] as ParentKey[]).map((key) => (
                      <ParentAccountFields
                        key={key}
                        idPrefix={key}
                        label={PARENT_LABELS[key]}
                        side="groom"
                        value={formData[key]}
                        errors={showFieldErrors ? allErrors[key] : undefined}
                        onChange={(next) => updateParent(key, next)}
                      />
                    ))}
                  </div>
                </div>

                <div className={styles.parentGroup}>
                  <h3 className={`${styles.parentGroupTitle} ${styles.parentGroupTitleBride}`}>
                    신부측
                  </h3>
                  <div className={styles.parentGrid}>
                    {(['brideOwn', 'brideFather', 'brideMother'] as ParentKey[]).map((key) => (
                      <ParentAccountFields
                        key={key}
                        idPrefix={key}
                        label={PARENT_LABELS[key]}
                        side="bride"
                        value={formData[key]}
                        errors={showFieldErrors ? allErrors[key] : undefined}
                        onChange={(next) => updateParent(key, next)}
                      />
                    ))}
                  </div>
                </div>
              </>
            )}

            {step.id === 'contacts' && (
              <>
                <div className={styles.parentGroup}>
                  <h3 className={`${styles.parentGroupTitle} ${styles.parentGroupTitleGroom}`}>
                    신랑측
                  </h3>
                  <div className={styles.parentGrid}>
                    {(['groom', 'groomFather', 'groomMother'] as PhoneKey[]).map((key) => (
                      <div className={styles.field} key={key}>
                        <label htmlFor={`phone-${key}`} className={styles.label}>
                          {PHONE_LABELS[key]}
                        </label>
                        <input
                          id={`phone-${key}`}
                          type="tel"
                          value={formData.phones[key]}
                          onChange={(event) => updatePhone(key, event.target.value)}
                          placeholder="예: 010-1234-5678"
                          className={styles.input}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className={styles.parentGroup}>
                  <h3 className={`${styles.parentGroupTitle} ${styles.parentGroupTitleBride}`}>
                    신부측
                  </h3>
                  <div className={styles.parentGrid}>
                    {(['bride', 'brideFather', 'brideMother'] as PhoneKey[]).map((key) => (
                      <div className={styles.field} key={key}>
                        <label htmlFor={`phone-${key}`} className={styles.label}>
                          {PHONE_LABELS[key]}
                        </label>
                        <input
                          id={`phone-${key}`}
                          type="tel"
                          value={formData.phones[key]}
                          onChange={(event) => updatePhone(key, event.target.value)}
                          placeholder="예: 010-1234-5678"
                          className={styles.input}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {step.id === 'review' && (
              <dl className={styles.reviewList}>
                <div className={styles.reviewRow}>
                  <dt className={styles.reviewKey}>신랑 · 신부</dt>
                  <dd className={styles.reviewVal}>
                    {heartLine(formData.groomName, formData.brideName) || '—'}
                  </dd>
                </div>
                <div className={styles.reviewRow}>
                  <dt className={styles.reviewKey}>제목</dt>
                  <dd className={styles.reviewVal}>{formData.title.trim() || '—'}</dd>
                </div>
                <div className={styles.reviewRow}>
                  <dt className={styles.reviewKey}>예식 일시</dt>
                  <dd className={styles.reviewVal}>
                    {formatWeddingDateTime(formData.weddingDateTime) || '—'}
                  </dd>
                </div>
                <div className={styles.reviewRow}>
                  <dt className={styles.reviewKey}>예식장</dt>
                  <dd className={styles.reviewVal}>
                    {formData.venueName.trim() || '—'}
                    {formData.venueAddress.trim() ? ` · ${formData.venueAddress.trim()}` : ''}
                  </dd>
                </div>
                <div className={styles.reviewRow}>
                  <dt className={styles.reviewKey}>사진</dt>
                  <dd className={styles.reviewVal}>
                    대표 {formData.mainImage || formData.mainImagePreviewUrl ? '등록됨' : '미등록'}{' '}
                    · 갤러리 {formData.galleryImages.length}장
                  </dd>
                </div>
              </dl>
            )}
          </section>

          <div className={styles.wizardNav}>
            <button
              type="button"
              className={styles.navBack}
              onClick={goPrev}
              disabled={stepIndex === 0}
            >
              이전
            </button>
            <p className={styles.navHelper}>
              {step.id === 'review'
                ? uploading
                  ? '이미지를 업로드하는 중이에요…'
                  : readyToSubmit
                    ? '모든 필수 항목을 입력했어요.'
                    : `필수 항목 ${REQUIRED_FIELD_COUNT - countCompletedRequiredFields(formData)}개가 더 필요해요.`
                : `${stepIndex + 1} / ${STEPS.length}`}
            </p>
            {/* 버튼은 항상 type="button"으로 둔다 — 단계 전환 중 같은 click 이벤트 안에서
                type이 submit으로 바뀌면 브라우저가 그 클릭의 기본 동작(폼 제출)을 실행해
                리뷰 단계 도착과 동시에 제출돼 버리는 React 리컨실리에이션 함정이 있다. */}
            <button
              type="button"
              className={styles.navNext}
              onClick={() => {
                if (step.id === 'review') void runSubmit();
                else goNext();
              }}
              disabled={step.id === 'review' && (!readyToSubmit || uploading)}
              aria-disabled={step.id === 'review' && (!readyToSubmit || uploading)}
            >
              {step.id === 'review' ? (uploading ? '업로드하는 중…' : '미리보기로 이동') : '다음'}
            </button>
          </div>
          {uploadError && (
            <p role="alert" className={styles.fieldError}>
              {uploadError}
            </p>
          )}
        </form>
      </div>
    </main>
  );
}
