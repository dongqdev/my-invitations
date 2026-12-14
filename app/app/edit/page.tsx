'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import styles from '../create/InvitationForm.module.css';

/**
 * 수동 수정 진입 페이지 — 슬러그 + 관리 코드 입력. (원클릭 링크 /edit/<토큰>은 별도 라우트
 * 핸들러가 처리하고, 실패 시 ?error= 를 달고 이 페이지로 보낸다.)
 *
 * 통과하면 `POST /api/edit/verify`가 `mi_edit` 쿠키를 심고, 여기서 /edit/form으로 이동한다.
 * 관리 코드 분실 시 `POST /api/edit/resend`로 소유 이메일에 재발급을 요청할 수 있다.
 */
function EditEntry() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const linkError = searchParams.get('error');

  const [slug, setSlug] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(
    linkError === 'invalid'
      ? '수정 링크가 올바르지 않거나 만료됐어요. 아래에 직접 입력해주세요.'
      : linkError === 'server'
        ? '처리 중 오류가 발생했어요. 아래에 직접 입력해주세요.'
        : null,
  );
  const [notice, setNotice] = useState<string | null>(null);

  async function verify() {
    setError(null);
    setNotice(null);
    if (!slug.trim() || !code.trim()) {
      setError('슬러그와 관리 코드를 모두 입력해주세요.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/edit/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: slug.trim(), code: code.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? '검증에 실패했어요.');
        return;
      }
      router.push('/edit/form');
    } catch {
      setError('네트워크 오류예요. 잠시 후 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    setNotice(null);
    if (!slug.trim()) {
      setError('재발급하려면 먼저 청첩장 주소(슬러그)를 입력해주세요.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/edit/resend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug: slug.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      setNotice(data.message ?? '소유자 이메일로 관리 코드를 보냈어요. 메일함을 확인해주세요.');
    } catch {
      setError('네트워크 오류예요. 잠시 후 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.container} style={{ maxWidth: 440 }}>
        <header className={styles.header}>
          <p className={styles.eyebrow}>청첩장 수정</p>
          <h1 className={styles.title}>관리 코드로 수정하기</h1>
          <p className={styles.subtitle}>
            청첩장 완성 시 받은 관리 코드와 주소(슬러그)를 입력하세요. 메일로 받은 원클릭 수정
            링크를 쓰면 이 입력 없이 바로 수정할 수 있어요.
          </p>
        </header>

        <div className={styles.form}>
          <div className={styles.field}>
            <label htmlFor="edit-slug" className={styles.label}>
              청첩장 주소 (슬러그)
            </label>
            <input
              id="edit-slug"
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder="예: hong-gil-dong_kim-yeong-hee"
              className={styles.input}
              disabled={busy}
            />
          </div>

          <div className={styles.field}>
            <label htmlFor="edit-code" className={styles.label}>
              관리 코드
            </label>
            <input
              id="edit-code"
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value.trim())}
              placeholder="완성 시 받은 10자리 코드"
              className={styles.input}
              disabled={busy}
            />
          </div>

          {notice && <p className={styles.fieldHelp}>{notice}</p>}
          {error && (
            <p role="alert" className={styles.fieldError}>
              {error}
            </p>
          )}

          <div className={styles.submitBar}>
            <button
              type="button"
              className={styles.submitButton}
              onClick={() => void verify()}
              disabled={busy}
              aria-disabled={busy}
            >
              {busy ? '확인 중…' : '수정 시작하기'}
            </button>
            <p className={styles.submitHelper}>
              관리 코드를 잊으셨나요?{' '}
              <button
                type="button"
                onClick={() => void resend()}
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
                소유자 이메일로 재발급
              </button>
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function EditEntryPage() {
  return (
    <Suspense fallback={<main style={{ minHeight: '40vh' }} aria-busy="true" />}>
      <EditEntry />
    </Suspense>
  );
}
