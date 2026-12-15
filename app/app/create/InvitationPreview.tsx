'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { WeddingAccounts } from '@/lib/accountTypes';
import type { WeddingContacts } from '@/lib/contactTypes';
import type { InvitationFormData, ParentInfo, PhoneKey } from './types';
import styles from './InvitationPreview.module.css';

/**
 * 신랑/신부 본인 + 부모님 계좌 정보(`ParentInfo.account`)를 `/api/confirm`이 받는
 * `WeddingAccounts` 형태로 바꾼다(`groomOwn`/`brideOwn`은 `WeddingAccounts`의
 * `groom`/`bride` 키로 매핑). `app/create/validation.ts`의 `validateParentGroup`과
 * 동일한 규칙 — 네 칸(성함/은행/예금주/계좌번호)이 전부 채워진 그룹만 계좌로
 * 포함한다. 폼 제출 시점에 이미 이 검증을 통과했어야 하지만(반쯤 채워진 그룹은
 * 제출 자체가 막힘), 여기서도 다시 확인해 방어적으로 걸러낸다 — 실수로 빈 계좌
 * 오브젝트가 저장소에 들어가는 일을 막기 위함.
 */
function buildAccountsPayload(data: InvitationFormData): WeddingAccounts {
  const accounts: WeddingAccounts = {};

  (
    [
      ['groom', data.groomOwn],
      ['bride', data.brideOwn],
      ['groomFather', data.groomFather],
      ['groomMother', data.groomMother],
      ['brideFather', data.brideFather],
      ['brideMother', data.brideMother],
    ] as Array<[keyof WeddingAccounts, ParentInfo]>
  ).forEach(([key, parent]) => {
    const { bank, holder, accountNumber } = parent.account;
    if (bank.trim() && holder.trim() && accountNumber.trim()) {
      accounts[key] = {
        bank: bank.trim(),
        holder: holder.trim(),
        accountNumber: accountNumber.trim(),
      };
    }
  });

  return accounts;
}

/** 연락처는 계좌와 달리 필드 하나(전화번호)뿐이라 트림 후 채워진 것만 옮기면 된다. */
function buildContactsPayload(data: InvitationFormData): WeddingContacts {
  const contacts: WeddingContacts = {};
  (Object.keys(data.phones) as PhoneKey[]).forEach((key) => {
    const value = data.phones[key].trim();
    if (value) contacts[key] = value;
  });
  return contacts;
}

interface InvitationPreviewProps {
  data: InvitationFormData;
  onEdit: () => void;
  /** 'create'(기본): 새로 발급. 'edit': 기존 청첩장 수정(관리코드 재노출 없음). */
  mode?: 'create' | 'edit';
  /** 알림 이메일 입력의 기본값(생성 모드에서 인증한 이메일을 미리 채운다). */
  notifyEmailDefault?: string;
  /** 발행(확정)이 성공해 statusPanel에 도달했을 때 한 번 호출된다 — 상위의 이탈 가드가
   * 이 신호로 "작성 중" 판정을 해제한다(이미 서버 저장이 끝났으므로 경고 불필요). */
  onPublished?: () => void;
}

/**
 * - idle: 확정 전.
 * - confirming: `/api/confirm` 요청 진행 중(config.yaml 생성 + git commit/push,
 *   harness-a04q.4.2). 서버 렌더링(`/i/<slug>`)이라 GitHub Pages 재빌드 대기가
 *   없다 — 응답이 오면 바로 ready다.
 * - ready: 확정 성공 — 링크 복사 버튼을 보여준다.
 * - error: `/api/confirm` 요청 자체가 실패.
 */
type ConfirmState = 'idle' | 'confirming' | 'ready' | 'error';

export default function InvitationPreview({
  data,
  onEdit,
  mode = 'create',
  notifyEmailDefault = '',
  onPublished,
}: InvitationPreviewProps) {
  const isEdit = mode === 'edit';
  const router = useRouter();
  const [confirmState, setConfirmState] = useState<ConfirmState>('idle');
  // 확정 성공 시 조립하는 공개 URL(`/i/<slug>`) — 서버 렌더링이라 별도 준비 대기가
  // 없다(harness-a04q.4.2).
  const [publishedUrl, setPublishedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // 생성 모드에서 확정 응답으로 1회 받는 관리(수정) 자격 — 관리코드/원클릭 수정 링크.
  // 다시 조회할 수 없으므로 화면에서 "지금 보관" 안내와 함께 보여준다.
  const [manageCode, setManageCode] = useState<string | null>(null);
  const [editUrl, setEditUrl] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  // 확정되면 링크를 받을 이메일(선택) — 확정 화면에서만 물어본다. 청첩장
  // 자체와는 무관한 배송용 정보라 InvitationFormData에는 넣지 않는다.
  const [email, setEmail] = useState(notifyEmailDefault);
  // 수정 모드 전용 삭제 흐름. idle → confirm(확인 다이얼로그) → deleting → done | error.
  const [deleteState, setDeleteState] = useState<
    'idle' | 'confirm' | 'deleting' | 'done' | 'error'
  >('idle');

  // 실제 청첩장(main.html)을 그대로 렌더링해 iframe에 보여주는 라이브 미리보기.
  // 예전엔 이 컴포넌트가 직접 그린 축소 카드였는데("계좌 정보 등은 다음 단계에서")
  // 실제 완성물과 형태가 많이 달라 "부실하다"는 피드백을 받았다 — `/api/preview`가
  // 같은 생성 함수(generateNerdkimInvitation)로 만든 진짜 HTML을 돌려준다.
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(true);

  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const previewDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current !== null) clearTimeout(copyResetTimerRef.current);
      if (previewDebounceRef.current !== null) clearTimeout(previewDebounceRef.current);
    };
  }, []);

  async function fetchPreviewHtml() {
    setPreviewLoading(true);
    try {
      const response = await fetch('/api/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: data.title,
          content: data.content,
          groomName: data.groomName,
          brideName: data.brideName,
          weddingDateTime: data.weddingDateTime,
          mainImageUrl: data.mainImagePreviewUrl,
          galleryImageUrls: data.galleryImages.map((image) => image.previewUrl),
          groomFatherName: data.groomFather.name,
          groomMotherName: data.groomMother.name,
          brideFatherName: data.brideFather.name,
          brideMotherName: data.brideMother.name,
          venueName: data.venueName,
          venueHall: data.venueHall,
          venueAddress: data.venueAddress,
          venueFloor: data.venueFloor,
          venueSubway: data.venueSubway,
          venueLat: data.venueLat,
          venueLng: data.venueLng,
          venueMapZoom: data.venueMapZoom,
          infoSubway: data.infoSubway,
          infoBus: data.infoBus,
          infoParking: data.infoParking,
          infoMeal: data.infoMeal,
          accounts: buildAccountsPayload(data),
          contacts: buildContactsPayload(data),
        }),
      });
      if (!response.ok) throw new Error(`unexpected status ${response.status}`);
      setPreviewHtml(await response.text());
    } catch (error) {
      console.error('미리보기 생성 실패', error);
    } finally {
      setPreviewLoading(false);
    }
  }

  useEffect(() => {
    if (previewDebounceRef.current !== null) clearTimeout(previewDebounceRef.current);
    previewDebounceRef.current = setTimeout(() => {
      void fetchPreviewHtml();
    }, 350);
    return () => {
      if (previewDebounceRef.current !== null) clearTimeout(previewDebounceRef.current);
    };
    // data 전체를 얕게 비교할 방법이 마땅치 않아 그대로 의존성에 둔다 — 편집
    // 화면을 오가며 바뀔 때만 재요청되면 충분하고, 키 입력마다는 debounce가 막는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  async function handleConfirm() {
    setConfirmState('confirming');
    try {
      // 발행 파이프라인을 트리거하는 지점. 이미지 업로드(R2)는 InvitationForm.tsx의
      // handleSubmit에서 이미 끝났으므로 여기 도달한 시점에
      // mainImagePreviewUrl/galleryImages[].previewUrl은 R2 공개 URL이다.
      // 서버(app/app/api/confirm/route.ts)가 슬러그 확정 → 계좌/연락처 별도 저장 →
      // custom/<slug>/config.yaml 커밋+push까지 수행한다(harness-a04q.4.2). `/i/<slug>`가
      // 매 요청 서버 렌더링이라 GitHub Pages 재빌드 대기가 없다 — 응답이 오면 바로
      // ready로 전환한다(과거 harness-8lh.5.4의 폴링은 harness-a04q에서 제거됨).
      const response = await fetch('/api/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: data.title,
          content: data.content,
          groomName: data.groomName,
          brideName: data.brideName,
          weddingDateTime: data.weddingDateTime,
          mainImageUrl: data.mainImagePreviewUrl,
          galleryImageUrls: data.galleryImages.map((image) => image.previewUrl),
          groomFatherName: data.groomFather.name,
          groomMotherName: data.groomMother.name,
          brideFatherName: data.brideFather.name,
          brideMotherName: data.brideMother.name,
          venueName: data.venueName,
          venueHall: data.venueHall,
          venueAddress: data.venueAddress,
          venueFloor: data.venueFloor,
          venueSubway: data.venueSubway,
          venueLat: data.venueLat,
          venueLng: data.venueLng,
          venueMapZoom: data.venueMapZoom,
          infoSubway: data.infoSubway,
          infoBus: data.infoBus,
          infoParking: data.infoParking,
          infoMeal: data.infoMeal,
          email: email.trim(),
          accounts: buildAccountsPayload(data),
          contacts: buildContactsPayload(data),
        }),
      });
      if (!response.ok) throw new Error(`unexpected status ${response.status}`);
      const result = (await response.json()) as {
        slug: string;
        mode?: 'create' | 'edit';
        manageCode?: string;
        editToken?: string;
        editUrl?: string;
      };
      setPublishedUrl(`${window.location.origin}/i/${result.slug}`);
      if (result.manageCode) setManageCode(result.manageCode);
      if (result.editUrl) {
        // 서버가 준 editUrl은 MY_INVITATIONS_API_BASE_URL 기준이라, 로컬/다른 오리진에서도
        // 보기 좋게 현재 오리진 + 토큰으로 다시 만든다(토큰만 뽑아 재조립).
        const token = result.editToken ?? result.editUrl.split('/edit/')[1] ?? '';
        setEditUrl(token ? `${window.location.origin}/edit/${token}` : result.editUrl);
      }
      setConfirmState('ready');
      onPublished?.();
    } catch (error) {
      console.error('확정 요청 실패', error);
      setConfirmState('error');
    }
  }

  /** '링크 복사' 버튼 — AccountSection/BottomBar와 동일한 clipboard+토스트 패턴. */
  async function handleCopyLink() {
    if (!publishedUrl) return;
    try {
      await navigator.clipboard.writeText(publishedUrl);
    } catch {
      // 클립보드 API가 없거나 권한이 없는 환경 — 다른 컴포넌트와 동일하게 조용히 무시.
      return;
    }
    if (copyResetTimerRef.current !== null) clearTimeout(copyResetTimerRef.current);
    setCopied(true);
    copyResetTimerRef.current = setTimeout(() => setCopied(false), 1600);
  }

  /** 수정 취소(나가기) — 저장하지 않은 변경을 버리고 홈으로 나간다. */
  function handleCancelEdit() {
    if (window.confirm('저장하지 않은 변경은 사라져요. 수정을 취소하고 나가시겠어요?')) {
      router.push('/');
    }
  }

  /** 삭제 실행 — mi_edit 세션의 slug를 서버에서 통째로 지운다(D1 5개 테이블 + R2 이미지). */
  async function handleDelete() {
    setDeleteState('deleting');
    try {
      const response = await fetch('/api/edit/delete', { method: 'POST' });
      if (!response.ok) throw new Error(`unexpected status ${response.status}`);
      setDeleteState('done');
    } catch (error) {
      console.error('청첩장 삭제 실패', error);
      setDeleteState('error');
    }
  }

  /** 관리코드/수정 링크 등 임의 텍스트 복사 — 어떤 필드를 복사했는지 짧게 표시한다. */
  async function copyText(field: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    setCopiedField(field);
    setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1600);
  }

  // 삭제 완료 — 다른 모든 내용을 대체하는 안내 화면.
  if (deleteState === 'done') {
    return (
      <main className={styles.page}>
        <div className={styles.container}>
          <p className={styles.eyebrow}>삭제 완료</p>
          <h1 className={styles.pageTitle}>청첩장이 삭제되었어요</h1>
          <p className={styles.pageSubtitle}>
            이 청첩장과 관련된 사진·계좌·연락처 정보가 모두 지워졌어요. 공유했던 링크도 더 이상
            열리지 않아요. 그동안 이용해주셔서 감사합니다.
          </p>
          <div className={styles.actionBar}>
            <Link
              href="/"
              className={styles.confirmButton}
              style={{ textDecoration: 'none', textAlign: 'center' }}
            >
              홈으로
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <p className={styles.eyebrow}>미리보기</p>
        <h1 className={styles.pageTitle}>이렇게 보여요</h1>
        <p className={styles.pageSubtitle}>
          하객분들께 실제로 보이는 화면과 비슷한 형태예요. 마음에 들면 확정해주세요.
        </p>

        <div className={styles.phone}>
          <div className={styles.phoneNotch} aria-hidden="true" />
          <div className={styles.phoneScreen}>
            {previewHtml ? (
              <iframe
                key={previewHtml.length /* 내용이 바뀌면 스크롤 위치를 처음으로 되돌린다 */}
                srcDoc={previewHtml}
                title="청첩장 미리보기"
                className={styles.phoneFrame}
                /* allow-modals: "개발자 버전"/"터미널 버전" 클릭을 가로채 보여주는
                   alert()가 뜨려면 필요하다(/api/preview가 주입하는 안내). */
                sandbox="allow-scripts allow-modals"
              />
            ) : (
              <div className={styles.phoneSkeleton} aria-hidden="true" />
            )}
            {previewLoading && (
              <div className={styles.phoneLoading} aria-hidden="true">
                <span className={styles.phoneLoadingDot} />
              </div>
            )}
          </div>
        </div>

        <p className={styles.note}>
          실제 청첩장 화면 그대로예요. 계좌·연락처도 입력하신 내용이 그대로 보여요.
        </p>
        <p className={styles.note}>
          단, 지금은 &ldquo;일반 버전&rdquo;만 미리 볼 수 있어요. &ldquo;개발자
          버전&rdquo;·&ldquo;터미널 버전&rdquo;은 확정 후 실제 링크에서 확인할 수 있어요.
        </p>

        {(confirmState === 'idle' || confirmState === 'confirming' || confirmState === 'error') && (
          <div className={styles.emailField}>
            <label htmlFor="notifyEmail" className={styles.emailLabel}>
              완성되면 링크 받을 이메일 (선택)
            </label>
            <p className={styles.emailHint}>
              나중에 브라우저에서 Ctrl+S(맥은 Cmd+S)로도 저장할 수 있어요.
            </p>
            <input
              id="notifyEmail"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="예: name@example.com"
              className={styles.emailInput}
            />
          </div>
        )}

        {(confirmState === 'idle' || confirmState === 'confirming' || confirmState === 'error') &&
          (deleteState === 'confirm' ? (
            <div className={styles.deleteConfirm} role="alertdialog" aria-label="청첩장 삭제 확인">
              <p className={styles.deleteConfirmText}>
                정말 이 청첩장을 삭제할까요? 공유된 링크도 바로 닫히고, 사진·계좌·연락처까지 모두
                지워져 되돌릴 수 없어요.
              </p>
              <div className={styles.deleteConfirmActions}>
                <button
                  type="button"
                  className={styles.editButton}
                  onClick={() => setDeleteState('idle')}
                >
                  아니요, 유지할게요
                </button>
                <button
                  type="button"
                  className={styles.deleteButton}
                  onClick={() => void handleDelete()}
                >
                  영구 삭제
                </button>
              </div>
            </div>
          ) : (
            <div className={styles.actionBar}>
              {isEdit ? (
                <>
                  <button
                    type="button"
                    className={styles.editButton}
                    onClick={handleCancelEdit}
                    disabled={deleteState === 'deleting'}
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    className={styles.deleteButton}
                    onClick={() => setDeleteState('confirm')}
                    disabled={confirmState === 'confirming' || deleteState === 'deleting'}
                  >
                    삭제
                  </button>
                  <button
                    type="button"
                    className={styles.confirmButton}
                    onClick={handleConfirm}
                    disabled={confirmState === 'confirming' || deleteState === 'deleting'}
                    aria-disabled={confirmState === 'confirming' || deleteState === 'deleting'}
                  >
                    {confirmState === 'confirming' ? '저장하는 중…' : '수정완료'}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className={styles.editButton} onClick={onEdit}>
                    편집
                  </button>
                  <button
                    type="button"
                    className={styles.confirmButton}
                    onClick={handleConfirm}
                    disabled={confirmState === 'confirming'}
                    aria-disabled={confirmState === 'confirming'}
                  >
                    {confirmState === 'confirming' ? '확정하는 중…' : '확정'}
                  </button>
                </>
              )}
            </div>
          ))}

        {isEdit && deleteState !== 'confirm' && confirmState !== 'ready' && (
          <button type="button" className={styles.backToEditLink} onClick={onEdit}>
            ← 다시 편집으로 돌아가기
          </button>
        )}

        {deleteState === 'error' && (
          <p className={styles.confirmStatusError} role="alert">
            삭제에 실패했어요. 잠시 후 다시 시도해주세요.
          </p>
        )}

        {confirmState === 'error' && (
          <p className={styles.confirmStatusError} role="alert">
            {isEdit
              ? '저장 요청에 실패했어요. 잠시 후 다시 시도해주세요.'
              : '확정 요청에 실패했어요. 잠시 후 다시 시도해주세요.'}
          </p>
        )}

        {confirmState === 'ready' && publishedUrl && (
          <div className={styles.statusPanel} role="status">
            <p className={styles.statusMessage}>
              {isEdit ? '수정이 저장됐어요!' : '청첩장이 배포됐어요!'}
            </p>
            <div className={styles.copyButtonWrap}>
              <span className={styles.copyToast} data-visible={copied} aria-live="polite">
                {copied ? '링크가 복사되었습니다' : ''}
              </span>
              <button
                type="button"
                className={styles.linkCopyButton}
                onClick={() => void handleCopyLink()}
              >
                링크 복사
              </button>
            </div>

            {!isEdit && manageCode && (
              <div className={styles.managePanel}>
                <p className={styles.manageTitle}>나중에 수정하려면 이 코드가 필요해요</p>
                <p className={styles.manageDesc}>
                  이 화면을 벗어나면 다시 보여드리지 않아요. 지금 꼭 복사해 보관하세요. 인증한
                  이메일로도 같은 내용을 보냈어요.
                </p>

                <span className={styles.manageLabel}>관리 코드</span>
                <div className={styles.manageRow}>
                  <code className={styles.manageCode}>{manageCode}</code>
                  <button
                    type="button"
                    className={styles.manageCopyButton}
                    onClick={() => void copyText('code', manageCode)}
                  >
                    {copiedField === 'code' ? '복사됨' : '복사'}
                  </button>
                </div>

                {editUrl && (
                  <>
                    <span className={styles.manageLabel}>원클릭 수정 링크</span>
                    <div className={styles.manageRow}>
                      <code className={`${styles.manageCode} ${styles.manageCodeUrl}`}>
                        {editUrl}
                      </code>
                      <button
                        type="button"
                        className={styles.manageCopyButton}
                        onClick={() => void copyText('editUrl', editUrl)}
                      >
                        {copiedField === 'editUrl' ? '복사됨' : '복사'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
