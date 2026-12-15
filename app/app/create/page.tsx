'use client';

import { useEffect, useState } from 'react';
import EmailGate from './EmailGate';
import InvitationEditor from './InvitationEditor';

/**
 * 청첩장 생성 페이지. 이메일 인증 게이트를 먼저 통과해야 폼이 보인다.
 *
 * 마운트 시 `GET /api/auth/status`로 `mi_gate` 세션 여부를 확인한다 — 이미 인증돼 있으면
 * 바로 폼(InvitationEditor), 아니면 EmailGate를 보여주고 인증 성공 후 폼으로 넘어간다.
 */
export default function CreateInvitationPage() {
  const [checked, setChecked] = useState(false);
  const [verifiedEmail, setVerifiedEmail] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/auth/status');
        const data = (await res.json().catch(() => ({}))) as {
          verified?: boolean;
          email?: string | null;
        };
        if (!cancelled && data.verified && data.email) setVerifiedEmail(data.email);
      } catch {
        // 상태 확인 실패 시 게이트를 보여준다(보수적).
      } finally {
        if (!cancelled) setChecked(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!checked) {
    return <main style={{ minHeight: '40vh' }} aria-busy="true" />;
  }

  if (!verifiedEmail) {
    return <EmailGate onVerified={(email) => setVerifiedEmail(email)} />;
  }

  return <InvitationEditor mode="create" notifyEmailDefault={verifiedEmail} />;
}
