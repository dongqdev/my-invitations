'use client';

import { useState } from 'react';
import styles from './InvitationForm.module.css';

/**
 * 생성 진입 전 이메일 인증 게이트 — 스팸 차단 + 소유자 식별.
 *
 * 1) 이메일 입력 → `POST /api/auth/request-code`로 6자리 코드 발송.
 * 2) 코드 입력 → `POST /api/auth/verify-code` 성공 시 서버가 `mi_gate` 쿠키를 심고,
 *    여기서 `onVerified(email)`을 불러 폼으로 넘어간다.
 */

interface EmailGateProps {
  onVerified: (email: string) => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function EmailGate({ onVerified }: EmailGateProps) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function requestCode() {
    setError(null);
    setNotice(null);
    if (!EMAIL_PATTERN.test(email.trim())) {
      setError('올바른 이메일 주소를 입력해주세요.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/request-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? '코드 발송에 실패했어요. 잠시 후 다시 시도해주세요.');
        return;
      }
      setStep('code');
      setNotice('인증 코드를 메일로 보냈어요. 메일함(스팸함 포함)을 확인해주세요.');
    } catch {
      setError('네트워크 오류예요. 잠시 후 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode() {
    setError(null);
    if (!code.trim()) {
      setError('코드를 입력해주세요.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), code: code.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; email?: string };
      if (!res.ok) {
        setError(data.error ?? '인증에 실패했어요.');
        return;
      }
      onVerified(data.email ?? email.trim().toLowerCase());
    } catch {
      setError('네트워크 오류예요. 잠시 후 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.container} style={{ maxWidth: 520 }}>
        <header className={styles.header}>
          <p className={styles.eyebrow}>이메일 인증</p>
          <h1 className={styles.title}>먼저 이메일을 인증해주세요</h1>
        </header>

        <div className={styles.form}>
          {/* 이메일 입력란 + "인증 코드 받기" 버튼을 한 줄로(좁은 화면에선 세로 스택). */}
          <div className={styles.gateRow}>
            <div className={styles.field}>
              <label htmlFor="gate-email" className={styles.label}>
                이메일
              </label>
              <input
                id="gate-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="예: name@example.com"
                className={styles.input}
                disabled={step === 'code' || busy}
              />
            </div>
            {step === 'email' && (
              <button
                type="button"
                className={styles.submitButton}
                onClick={() => void requestCode()}
                disabled={busy}
                aria-disabled={busy}
              >
                {busy ? '보내는 중…' : '인증 코드 받기'}
              </button>
            )}
          </div>

          {/* 안내 문구는 입력 줄 아래 보조 텍스트로 둔다. */}
          <p className={styles.gateHelper}>
            스팸을 막기 위해 이메일 인증 후 청첩장을 만들 수 있어요. 인증한 이메일이 이 청첩장의
            소유자가 되고, 나중에 수정할 때 쓰여요.
          </p>

          {step === 'code' && (
            <>
              {/* 코드 입력란 + "인증하고 시작하기" 버튼도 같은 인라인 패턴으로. */}
              <div className={styles.gateRow}>
                <div className={styles.field}>
                  <label htmlFor="gate-code" className={styles.label}>
                    인증 코드 (6자리)
                  </label>
                  <input
                    id="gate-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="메일로 받은 6자리 숫자"
                    className={styles.input}
                    disabled={busy}
                  />
                </div>
                <button
                  type="button"
                  className={styles.submitButton}
                  onClick={() => void verifyCode()}
                  disabled={busy}
                  aria-disabled={busy}
                >
                  {busy ? '확인 중…' : '인증하고 시작하기'}
                </button>
              </div>
              <p className={styles.submitHelper} style={{ flex: 'initial' }}>
                코드를 못 받으셨나요?{' '}
                <button
                  type="button"
                  onClick={() => void requestCode()}
                  disabled={busy}
                  style={{
                    background: 'none',
                    border: 'none',
                    textDecoration: 'underline',
                    cursor: 'pointer',
                    padding: 0,
                    font: 'inherit',
                    color: 'inherit',
                  }}
                >
                  다시 보내기
                </button>
              </p>
            </>
          )}

          {notice && (
            <p className={styles.fieldHelp} style={{ color: 'inherit' }}>
              {notice}
            </p>
          )}
          {error && (
            <p role="alert" className={styles.fieldError}>
              {error}
            </p>
          )}
        </div>
      </div>
    </main>
  );
}
