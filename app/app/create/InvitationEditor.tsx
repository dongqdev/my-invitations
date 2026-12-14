'use client';

import { useEffect, useState } from 'react';
import InvitationForm from './InvitationForm';
import InvitationPreview from './InvitationPreview';
import CreateExitGuard from './CreateExitGuard';
import {
  createEmptyInvitationFormData,
  createTestInvitationFormData,
  type InvitationFormData,
} from './types';

/** 랜딩 CTA 5연타로 심어진 테스트 자동입력 플래그 — InvitationEditor 최초 마운트에서
 * 한 번만 소비한다(읽는 즉시 제거). create/page.tsx가 클라이언트 전용으로만
 * InvitationEditor를 렌더하므로 SSR 하이드레이션 불일치 걱정 없이 세션스토리지를 읽는다. */
const TEST_AUTOFILL_KEY = 'mi_test_autofill';

type Stage = 'form' | 'preview';

interface InvitationEditorProps {
  /** 'create'(기본): 새 청첩장. 'edit': 기존 청첩장 수정(확정 시 /api/confirm이 수정 세션으로 덮어씀). */
  mode?: 'create' | 'edit';
  /** 수정 모드에서 폼을 미리 채울 기존 데이터. */
  initialData?: InvitationFormData;
  /** 확정 화면 알림 이메일의 기본값(생성 모드에서 인증 이메일). */
  notifyEmailDefault?: string;
}

/**
 * 생성·수정 공용 에디터. 폼 ↔ 미리보기 2단계를 오간다. 원래 create/page.tsx에 있던
 * 로직을 재사용 가능하게 분리한 것 — /create(생성)와 /edit/form(수정)이 모두 쓴다.
 */
export default function InvitationEditor({
  mode = 'create',
  initialData,
  notifyEmailDefault = '',
}: InvitationEditorProps) {
  const [stage, setStage] = useState<Stage>('form');
  // 테스트 자동입력 플래그를 최초 마운트에서 한 번만 소비한다. create 모드이고 외부에서
  // 넘겨준 initialData가 없을 때만(수정 모드/기존 데이터 우선) 적용한다.
  const [{ effectiveInitial, isTest }] = useState<{
    effectiveInitial: InvitationFormData | undefined;
    isTest: boolean;
  }>(() => {
    if (mode === 'create' && !initialData) {
      try {
        if (sessionStorage.getItem(TEST_AUTOFILL_KEY) === '1') {
          sessionStorage.removeItem(TEST_AUTOFILL_KEY);
          return { effectiveInitial: createTestInvitationFormData(), isTest: true };
        }
      } catch {
        // 세션스토리지 접근 불가 시 일반 흐름으로 진행한다.
      }
    }
    return { effectiveInitial: initialData, isTest: false };
  });
  // 테스트 데이터가 적용된 경우에만 토스트를 띄운 채로 시작하고, 아래 effect가 잠시 뒤 닫는다.
  const [showTestToast, setShowTestToast] = useState(isTest);
  const [previewData, setPreviewData] = useState<InvitationFormData>(
    () => effectiveInitial ?? createEmptyInvitationFormData(),
  );

  // 작성 중 여부(생성 흐름의 이탈 경고 가드용). 테스트 자동입력이면 처음부터 작성 중이다.
  const [dirty, setDirty] = useState(isTest);
  // 발행(확정) 성공 여부 — 성공하면 서버 저장이 끝났으므로 이탈 경고를 더는 띄우지 않는다.
  const [published, setPublished] = useState(false);

  // 안내 토스트를 잠깐 띄웠다 자동으로 닫는다(닫기는 타이머 콜백에서만 setState).
  useEffect(() => {
    if (!isTest) return;
    const timer = setTimeout(() => setShowTestToast(false), 4500);
    return () => clearTimeout(timer);
  }, [isTest]);

  // InvitationForm은 언마운트하지 않고 CSS로만 숨긴다 — 언마운트하면
  // blob 미리보기 URL을 정리하는 cleanup effect가 돌아 이미지가 깨지고,
  // '편집'으로 돌아왔을 때 입력값을 되살리는 로직도 따로 필요해진다.
  // 같은 컴포넌트 인스턴스를 계속 살려두면 두 문제 모두 자연히 해결된다.
  return (
    <>
      {mode === 'create' && <CreateExitGuard active={dirty && !published} />}
      {showTestToast && (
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
      <div style={{ display: stage === 'form' ? undefined : 'none' }}>
        <InvitationForm
          mode={mode}
          initialData={effectiveInitial}
          onDirtyChange={setDirty}
          onSubmitSuccess={(data) => {
            setPreviewData(data);
            setStage('preview');
          }}
        />
      </div>
      {stage === 'preview' && (
        <InvitationPreview
          data={previewData}
          mode={mode}
          notifyEmailDefault={notifyEmailDefault}
          onEdit={() => setStage('form')}
          onPublished={() => setPublished(true)}
        />
      )}
    </>
  );
}
