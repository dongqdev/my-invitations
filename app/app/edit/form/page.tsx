'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import InvitationEditor from '../../create/InvitationEditor';
import { buildFormDataFromInvitation, type EditInviteConfig } from '../buildFormData';
import type { InvitationFormData } from '../../create/types';
import type { WeddingAccounts } from '@/lib/accountTypes';
import type { WeddingContacts } from '@/lib/contactTypes';
import styles from '../../create/InvitationForm.module.css';

/**
 * 수정 폼 — `GET /api/edit/data`로 기존 데이터를 불러와 폼을 채우고, 확정 시 /api/confirm이
 * `mi_edit` 세션을 보고 같은 slug를 덮어쓴다. 수정 세션이 없으면(직접 접근/만료) 안내 후
 * 수동 입력 페이지로 돌아가게 한다.
 */
type LoadState =
  | { kind: 'loading' }
  | { kind: 'unauthorized' }
  | { kind: 'error' }
  | { kind: 'ready'; data: InvitationFormData; email: string };

export default function EditFormPage() {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/edit/data');
        if (res.status === 401) {
          if (!cancelled) setState({ kind: 'unauthorized' });
          return;
        }
        if (!res.ok) {
          if (!cancelled) setState({ kind: 'error' });
          return;
        }
        const data = (await res.json()) as {
          slug: string;
          config: EditInviteConfig;
          accounts: WeddingAccounts;
          contacts: WeddingContacts;
        };
        const formData = buildFormDataFromInvitation(data.config, data.accounts, data.contacts);
        if (!cancelled) setState({ kind: 'ready', data: formData, email: '' });
      } catch {
        if (!cancelled) setState({ kind: 'error' });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === 'loading') {
    return <main style={{ minHeight: '40vh' }} aria-busy="true" />;
  }

  if (state.kind === 'unauthorized' || state.kind === 'error') {
    return (
      <main className={styles.page}>
        <div className={styles.container} style={{ maxWidth: 440 }}>
          <header className={styles.header}>
            <h1 className={styles.title}>수정 세션이 없어요</h1>
            <p className={styles.subtitle}>
              {state.kind === 'unauthorized'
                ? '수정하려면 관리 코드로 다시 인증해주세요.'
                : '불러오는 중 오류가 발생했어요. 다시 시도해주세요.'}
            </p>
          </header>
          <div className={styles.submitBar}>
            <Link href="/edit" className={styles.submitButton} style={{ textDecoration: 'none' }}>
              수정 페이지로 이동
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return <InvitationEditor mode="edit" initialData={state.data} />;
}
