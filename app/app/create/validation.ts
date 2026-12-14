import {
  type InvitationFormData,
  type ParentInfo,
  type ParentKey,
  PARENT_KEYS,
  PARENT_LABELS,
} from './types';

export interface ParentFieldErrors {
  name?: string;
  bank?: string;
  holder?: string;
  accountNumber?: string;
}

export interface FieldErrors {
  mainImage?: string;
  title?: string;
  content?: string;
  weddingDateTime?: string;
  groomName?: string;
  brideName?: string;
  venueName?: string;
  venueAddress?: string;
  groomOwn?: ParentFieldErrors;
  brideOwn?: ParentFieldErrors;
  groomFather?: ParentFieldErrors;
  groomMother?: ParentFieldErrors;
  brideFather?: ParentFieldErrors;
  brideMother?: ParentFieldErrors;
}

/**
 * 최상위 필수 항목만 검사한다. 대표 이미지 / 제목 / 내용 / 예식 일시 /
 * 신랑·신부 성함 / 예식장 이름·주소 — 이 여덟 개는 항상 필수다. 제출 버튼
 * 활성화 여부는 이 결과만으로 결정한다(신랑·신부 본인 및 부모님 계좌 섹션은
 * 항목 전체가 선택이므로 버튼을 막지 않는다 — 아래 validateParentGroup 참고). 예식장
 * 상세 정보 중 홀/층/지하철/지도좌표는 선택 입력이다 — 지도좌표(위도·경도·
 * 확대 레벨)가 비어 있으면 지도 없이 텍스트 안내만 노출하는 게 원본
 * nerdkim 템플릿의 설계다.
 */
export function validateRequiredFields(data: InvitationFormData): FieldErrors {
  const errors: FieldErrors = {};
  // 대표 이미지는 새로 고른 File(mainImage)이 있거나, 수정 모드처럼 기존 이미지 URL
  // (mainImagePreviewUrl)이 이미 있으면 충족된 것으로 본다.
  if (!data.mainImage && !data.mainImagePreviewUrl)
    errors.mainImage = '대표 이미지를 등록해주세요.';
  if (!data.title.trim()) errors.title = '제목을 입력해주세요.';
  if (!data.content.trim()) errors.content = '내용을 입력해주세요.';
  if (!data.weddingDateTime) errors.weddingDateTime = '예식 날짜와 시간을 선택해주세요.';
  if (!data.groomName.trim()) errors.groomName = '신랑 성함을 입력해주세요.';
  if (!data.brideName.trim()) errors.brideName = '신부 성함을 입력해주세요.';
  if (!data.venueName.trim()) errors.venueName = '예식장 이름을 입력해주세요.';
  if (!data.venueAddress.trim()) errors.venueAddress = '예식장 주소를 입력해주세요.';
  return errors;
}

/**
 * 신랑/신부 본인 또는 부모님 성함+계좌 한 세트는 통째로 선택 항목이다(계좌를
 * 공개하지 않는 가정도 있으므로). 다만 계좌 정보(은행/예금주/계좌번호) 중 하나라도
 * 입력을 시작했다면 그 세트는 네 칸을 전부 채워야 한다 — 반쯤 채워진 계좌 정보를
 * 그대로 두지 않기 위함.
 *
 * "성함(name)"은 세트를 시작시키는 트리거에서 제외한다 — 신규 생성 흐름에서 1단계의
 * 신랑·신부 이름이 신랑/신부 본인 성함으로 자동 프리필되는데, 그 이름만 있고 계좌는
 * 비운 상태를 "계좌 미입력"으로 봐야 하기 때문이다(그래야 계좌를 공개하지 않는 사용자가
 * 프리필된 성함 탓에 계좌를 억지로 채우지 않아도 된다). 성함만 있고 계좌가 비면
 * 직렬화 단계(buildAccountsPayload)에서 통째로 빠지므로 깨진 계좌 섹션이 생기지 않는다.
 * 계좌 입력을 시작한 경우에는 성함도 함께 필수다(프리필돼 있으면 이미 충족).
 */
export function validateParentGroup(parent: ParentInfo): ParentFieldErrors | undefined {
  const filled = {
    name: parent.name.trim().length > 0,
    bank: parent.account.bank.trim().length > 0,
    holder: parent.account.holder.trim().length > 0,
    accountNumber: parent.account.accountNumber.trim().length > 0,
  };
  const accountStarted = filled.bank || filled.holder || filled.accountNumber;
  const allFilled = filled.name && filled.bank && filled.holder && filled.accountNumber;
  if (!accountStarted || allFilled) return undefined;

  const errors: ParentFieldErrors = {};
  if (!filled.name) errors.name = '성함을 입력해주세요.';
  if (!filled.bank) errors.bank = '은행을 입력해주세요.';
  if (!filled.holder) errors.holder = '예금주를 입력해주세요.';
  if (!filled.accountNumber) errors.accountNumber = '계좌번호를 입력해주세요.';
  return errors;
}

export function validateInvitationForm(data: InvitationFormData): FieldErrors {
  const errors = validateRequiredFields(data);
  for (const key of PARENT_KEYS) {
    const parentErrors = validateParentGroup(data[key]);
    if (parentErrors) errors[key] = parentErrors;
  }
  return errors;
}

export function hasAnyError(errors: FieldErrors): boolean {
  return Object.keys(errors).length > 0;
}

/** 제출 버튼 활성화 조건: 최상위 필수 항목만 채워지면 된다. */
export function isReadyToSubmit(data: InvitationFormData): boolean {
  return !hasAnyError(validateRequiredFields(data));
}

/** 오류 요약 패널(role="alert")에 뿌릴 사람이 읽는 문장 목록. */
export function toSummaryMessages(errors: FieldErrors): string[] {
  const messages: string[] = [];
  if (errors.mainImage) messages.push(errors.mainImage);
  if (errors.title) messages.push(errors.title);
  if (errors.content) messages.push(errors.content);
  if (errors.weddingDateTime) messages.push(errors.weddingDateTime);
  if (errors.groomName) messages.push(errors.groomName);
  if (errors.brideName) messages.push(errors.brideName);
  if (errors.venueName) messages.push(errors.venueName);
  if (errors.venueAddress) messages.push(errors.venueAddress);
  for (const key of PARENT_KEYS) {
    const parentErrors = errors[key as ParentKey];
    if (!parentErrors) continue;
    const missing = Object.values(parentErrors).filter(Boolean);
    if (missing.length > 0) {
      messages.push(`${PARENT_LABELS[key]} 계좌 정보를 마저 입력해주세요.`);
    }
  }
  return messages;
}
