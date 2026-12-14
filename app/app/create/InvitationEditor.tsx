'use client';

import { useState } from 'react';
import InvitationForm from './InvitationForm';
import InvitationPreview from './InvitationPreview';
import CreateExitGuard from './CreateExitGuard';
import { createEmptyInvitationFormData, type InvitationFormData } from './types';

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
 *
 * 테스트 자동입력은 InvitationForm 안의 "$ build invitation" 라벨 5연타로 발동한다
 * (게이트 통과 후 위저드가 떠 있는 상태에서만 동작) — 여기서는 관여하지 않는다.
 */
export default function InvitationEditor({
  mode = 'create',
  initialData,
  notifyEmailDefault = '',
}: InvitationEditorProps) {
  const [stage, setStage] = useState<Stage>('form');
  const [previewData, setPreviewData] = useState<InvitationFormData>(
    () => initialData ?? createEmptyInvitationFormData(),
  );

  // 작성 중 여부(생성 흐름의 이탈 경고 가드용) — InvitationForm이 보고한다.
  const [dirty, setDirty] = useState(false);
  // 발행(확정) 성공 여부 — 성공하면 서버 저장이 끝났으므로 이탈 경고를 더는 띄우지 않는다.
  const [published, setPublished] = useState(false);

  // InvitationForm은 언마운트하지 않고 CSS로만 숨긴다 — 언마운트하면
  // blob 미리보기 URL을 정리하는 cleanup effect가 돌아 이미지가 깨지고,
  // '편집'으로 돌아왔을 때 입력값을 되살리는 로직도 따로 필요해진다.
  // 같은 컴포넌트 인스턴스를 계속 살려두면 두 문제 모두 자연히 해결된다.
  return (
    <>
      {mode === 'create' && <CreateExitGuard active={dirty && !published} />}
      <div style={{ display: stage === 'form' ? undefined : 'none' }}>
        <InvitationForm
          mode={mode}
          initialData={initialData}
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
