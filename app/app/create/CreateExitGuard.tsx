'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

/**
 * 생성 위저드 이탈 경고 가드. `active`(= 작성 중, 최소 1개 필드 입력됨)일 때:
 *
 * - 브라우저 뒤로가기(popstate)를 가로채 커스텀 확인 모달을 띄운다. Next.js App Router는
 *   자기 라우터가 만들지 않은 history state(여기선 센티넬 `{ miExitGuard: true }`)의
 *   popstate는 무시하므로(문서 messages/popstate-state-empty), 네이티브 history로 직접
 *   센티넬을 심어 첫 뒤로가기를 가로챈다.
 * - 탭 닫기/새로고침은 beforeunload로 브라우저 기본 확인을 보조로 띄운다(문구 커스텀 불가).
 *
 * 확인 시: sessionStorage의 테스트 플래그를 정리하고 홈(/)으로 이동한다 — 이동으로
 * InvitationEditor가 언마운트되며 작성 중이던 폼 상태도 함께 사라진다. 취소 시: 센티넬이
 * 이미 다시 심어져 있어 현재 위저드가 그대로 유지된다.
 */
export default function CreateExitGuard({ active }: { active: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  // 탭 닫기/새로고침 보조 경고.
  useEffect(() => {
    if (!active) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [active]);

  // 뒤로가기 가로채기.
  useEffect(() => {
    if (!active) return;
    window.history.pushState({ miExitGuard: true }, '');
    const onPopState = () => {
      // 뒤로가기가 센티넬을 소비했으니 다시 심어 현재 화면을 유지한 채 모달만 띄운다.
      window.history.pushState({ miExitGuard: true }, '');
      setOpen(true);
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      // 가드가 꺼질 때(예: 발행 성공) 우리가 맨 위에 심어둔 센티넬을 제거해, 이후 뒤로가기가
      // 바로 정상 이동하도록 한다. 센티넬이 맨 위가 아니면(이미 다른 곳으로 이동 중) 건드리지 않는다.
      const state = window.history.state as { miExitGuard?: boolean } | null;
      if (state?.miExitGuard) window.history.back();
    };
  }, [active]);

  // 모달이 열리면 기본 포커스를 "계속 작성"(취소)로 둔다 — 파괴적 동작(나가기)을 기본으로 두지 않음.
  useEffect(() => {
    if (open) cancelButtonRef.current?.focus();
  }, [open]);

  function confirmLeave() {
    setOpen(false);
    try {
      sessionStorage.removeItem('mi_test_autofill');
    } catch {
      // 접근 불가해도 이동은 진행한다.
    }
    router.push('/');
  }

  function cancelLeave() {
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mi-exit-title"
      aria-describedby="mi-exit-desc"
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancelLeave();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 2000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        background: 'rgba(8, 9, 12, 0.72)',
        backdropFilter: 'blur(2px)',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 380,
          background: '#14161c',
          color: '#eef1f5',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: 16,
          boxShadow: '0 20px 60px rgba(0, 0, 0, 0.55)',
          padding: '22px 20px 18px',
        }}
      >
        <h2
          id="mi-exit-title"
          style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700, letterSpacing: '-0.01em' }}
        >
          작성 중인 청첩장이 취소됩니다
        </h2>
        <p
          id="mi-exit-desc"
          style={{ margin: '0 0 18px', fontSize: 14, lineHeight: 1.6, color: '#c3c9d4' }}
        >
          지금 나가시면 입력하신 내용이 모두 사라져요. 나가시겠어요?
        </p>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            ref={cancelButtonRef}
            type="button"
            onClick={cancelLeave}
            style={{
              flex: 1,
              minHeight: 46,
              borderRadius: 10,
              border: '1px solid rgba(255, 255, 255, 0.22)',
              background: '#1b1e26',
              color: '#eef1f5',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            계속 작성
          </button>
          <button
            type="button"
            onClick={confirmLeave}
            style={{
              flex: 1,
              minHeight: 46,
              borderRadius: 10,
              border: '1px solid rgba(255, 128, 137, 0.6)',
              background: 'rgba(255, 128, 137, 0.14)',
              color: '#ff9aa2',
              fontSize: 14,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            나가기 (작성 취소)
          </button>
        </div>
      </div>
    </div>
  );
}
