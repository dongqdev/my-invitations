'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import styles from './admin.module.css';
import type { AdminInvitationItem } from '../api/admin/invitations/route';

/**
 * /admin — 운영자(본인) 전용 전체 청첩장 관리 페이지.
 *
 * 미인증(또는 세션 만료)이면 /api/admin/invitations가 401을 주므로 로그인 폼을 띄우고,
 * 로그인 성공 시 전체 목록 표를 보여준다. 모든 데이터·조작은 /api/admin/*(mi_admin 세션)으로
 * 보호된다. 검색/정렬은 클라이언트에서 처리한다.
 */

type Status = 'loading' | 'login' | 'ready';
type SortKey = 'title' | 'couple' | 'owner' | 'created' | 'wedding' | 'expiry';
type SortDir = 'asc' | 'desc';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** epoch ms → datetime-local 입력값("YYYY-MM-DDTHH:mm", KST 벽시계). */
function toKstInput(ms: number): string {
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 16);
}
/** datetime-local 입력값(KST 벽시계) → epoch ms. 해석 불가면 null. */
function fromKstInput(value: string): number | null {
  const t = Date.parse(`${value}:00+09:00`);
  return Number.isNaN(t) ? null : t;
}
/** epoch ms → "YYYY-MM-DD HH:mm"(KST) 표시. null이면 대시. */
function fmtInstant(ms: number | null): string {
  if (ms === null) return '—';
  return toKstInput(ms).replace('T', ' ');
}
/** "YYYY-MM-DDTHH:mm" 예식일 문자열 → "YYYY-MM-DD HH:mm" 표시. 빈 값은 대시. */
function fmtWedding(value: string): string {
  return value ? value.replace('T', ' ') : '—';
}

export default function AdminPage() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>('loading');
  const [items, setItems] = useState<AdminInvitationItem[]>([]);

  // 로그인 폼
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  // 표 상호작용
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'created', dir: 'desc' });
  const [expiryEdit, setExpiryEdit] = useState<{ slug: string; value: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminInvitationItem | null>(null);
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 2600);
  }, []);

  const loadList = useCallback(async (): Promise<'ok' | 'unauth' | 'error'> => {
    try {
      const res = await fetch('/api/admin/invitations', { cache: 'no-store' });
      if (res.status === 401) return 'unauth';
      if (!res.ok) return 'error';
      const data = (await res.json()) as { items: AdminInvitationItem[] };
      setItems(data.items);
      return 'ok';
    } catch {
      return 'error';
    }
  }, []);

  // 최초 진입: 세션 있으면 표, 없으면 로그인.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result = await loadList();
      if (cancelled) return;
      setStatus(result === 'ok' ? 'ready' : 'login');
    })();
    return () => {
      cancelled = true;
    };
  }, [loadList]);

  async function handleLogin(event: React.FormEvent) {
    event.preventDefault();
    setLoginError('');
    setLoggingIn(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setLoginError(data.error ?? '로그인에 실패했습니다.');
        return;
      }
      setPassword('');
      const result = await loadList();
      setStatus(result === 'ok' ? 'ready' : 'login');
      if (result !== 'ok') setLoginError('목록을 불러오지 못했습니다.');
    } catch {
      setLoginError('네트워크 오류가 발생했습니다.');
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => {});
    setItems([]);
    setStatus('login');
  }

  async function copyShare(slug: string) {
    const url = `${window.location.origin}/i/${slug}`;
    try {
      await navigator.clipboard.writeText(url);
      showToast('공유 주소를 복사했어요');
    } catch {
      showToast(url);
    }
  }

  async function openAdminEdit(slug: string) {
    setBusySlug(slug);
    try {
      const res = await fetch(`/api/admin/edit/${encodeURIComponent(slug)}`, { method: 'POST' });
      if (!res.ok) {
        showToast('수정 세션을 열지 못했어요');
        return;
      }
      router.push('/edit/form');
    } catch {
      showToast('수정 세션을 열지 못했어요');
    } finally {
      setBusySlug(null);
    }
  }

  async function patchExpiry(slug: string, expiresAt: number | null) {
    setBusySlug(slug);
    try {
      const res = await fetch(`/api/admin/invitations/${encodeURIComponent(slug)}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expiresAt }),
      });
      if (!res.ok) {
        showToast('만료예정일 저장에 실패했어요');
        return;
      }
      setExpiryEdit(null);
      await loadList();
      showToast(expiresAt === null ? '기본값(예식+3일)으로 되돌렸어요' : '만료예정일을 저장했어요');
    } finally {
      setBusySlug(null);
    }
  }

  async function doDelete(slug: string) {
    setBusySlug(slug);
    try {
      const res = await fetch(`/api/admin/invitations/${encodeURIComponent(slug)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        showToast('삭제에 실패했어요');
        return;
      }
      setDeleteTarget(null);
      await loadList();
      showToast('삭제했어요');
    } finally {
      setBusySlug(null);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = q
      ? items.filter((it) =>
          [it.title, it.groomName, it.brideName, it.ownerEmail ?? '', it.slug]
            .join(' ')
            .toLowerCase()
            .includes(q),
        )
      : items.slice();
    const dir = sort.dir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      let av: string | number;
      let bv: string | number;
      switch (sort.key) {
        case 'title':
          av = a.title;
          bv = b.title;
          break;
        case 'couple':
          av = `${a.groomName}${a.brideName}`;
          bv = `${b.groomName}${b.brideName}`;
          break;
        case 'owner':
          av = a.ownerEmail ?? '';
          bv = b.ownerEmail ?? '';
          break;
        case 'wedding':
          av = a.weddingDateTime;
          bv = b.weddingDateTime;
          break;
        case 'expiry':
          av = a.effectiveExpiresAt ?? Number.POSITIVE_INFINITY;
          bv = b.effectiveExpiresAt ?? Number.POSITIVE_INFINITY;
          break;
        default:
          av = a.createdAt;
          bv = b.createdAt;
      }
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir;
      return String(av).localeCompare(String(bv), 'ko') * dir;
    });
    return rows;
  }, [items, query, sort]);

  function toggleSort(key: SortKey) {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'created' || key === 'wedding' || key === 'expiry' ? 'desc' : 'asc' },
    );
  }

  function sortArrow(key: SortKey) {
    if (sort.key !== key) return null;
    return <span className={styles.sortArrow}>{sort.dir === 'asc' ? '▲' : '▼'}</span>;
  }

  if (status === 'loading') {
    return <main className={styles.page} aria-busy="true" />;
  }

  if (status === 'login') {
    return (
      <main className={styles.page}>
        <div className={styles.loginWrap}>
          <p className={styles.eyebrow}>$ admin login</p>
          <form className={styles.loginCard} onSubmit={handleLogin}>
            <h1 className={styles.loginTitle}>청첩장 관리자</h1>
            <p className={styles.loginDesc}>
              운영자 전용 페이지입니다. 이메일과 비밀번호로 로그인하세요.
            </p>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="admin-email">
                이메일
              </label>
              <input
                id="admin-email"
                className={styles.input}
                type="email"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loggingIn}
              />
            </div>
            <div className={styles.field}>
              <label className={styles.label} htmlFor="admin-password">
                비밀번호
              </label>
              <input
                id="admin-password"
                className={styles.input}
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loggingIn}
              />
            </div>
            <p className={styles.error}>{loginError}</p>
            <button className={styles.btnPrimary} type="submit" disabled={loggingIn}>
              {loggingIn ? '확인 중…' : '로그인'}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page}>
      <div className={styles.container}>
        <div className={styles.topbar}>
          <div>
            <h1 className={styles.h1}>청첩장 관리자</h1>
            <p className={styles.sub}>
              전체 청첩장을 보고 만료일 수정 · 삭제 · 링크 복사할 수 있어요.
            </p>
          </div>
          <button className={styles.btn} type="button" onClick={handleLogout}>
            로그아웃
          </button>
        </div>

        <div className={styles.toolbar}>
          <input
            className={styles.search}
            type="search"
            placeholder="제목 · 신랑/신부 · 소유자 이메일 · 슬러그 검색"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <span className={styles.count}>
            {filtered.length} / {items.length}건
          </span>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.thSort} onClick={() => toggleSort('title')}>
                  제목{sortArrow('title')}
                </th>
                <th className={styles.thSort} onClick={() => toggleSort('couple')}>
                  신랑 ♥ 신부{sortArrow('couple')}
                </th>
                <th className={styles.thSort} onClick={() => toggleSort('owner')}>
                  소유자{sortArrow('owner')}
                </th>
                <th className={styles.thSort} onClick={() => toggleSort('created')}>
                  생성일{sortArrow('created')}
                </th>
                <th className={styles.thSort} onClick={() => toggleSort('wedding')}>
                  예식일{sortArrow('wedding')}
                </th>
                <th className={styles.thSort} onClick={() => toggleSort('expiry')}>
                  만료예정일{sortArrow('expiry')}
                </th>
                <th>액션</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={7} className={styles.empty}>
                    {items.length === 0 ? '등록된 청첩장이 없어요.' : '검색 결과가 없어요.'}
                  </td>
                </tr>
              )}
              {filtered.map((it) => {
                const editing = expiryEdit?.slug === it.slug;
                const busy = busySlug === it.slug;
                return (
                  <tr key={it.slug}>
                    <td className={styles.titleCell}>
                      {it.title || <span className={styles.muted}>(제목 없음)</span>}
                      <div className={styles.slug}>{it.slug}</div>
                    </td>
                    <td className={styles.couple}>
                      <span className={styles.groom}>{it.groomName || '—'}</span>
                      <span className={styles.heart}>♥</span>
                      <span className={styles.bride}>{it.brideName || '—'}</span>
                    </td>
                    <td className={it.ownerEmail ? undefined : styles.muted}>
                      {it.ownerEmail ?? '(소유자 없음)'}
                    </td>
                    <td className={styles.mono}>{fmtInstant(it.createdAt)}</td>
                    <td className={styles.mono}>{fmtWedding(it.weddingDateTime)}</td>
                    <td>
                      <span className={styles.mono}>{fmtInstant(it.effectiveExpiresAt)}</span>
                      {it.expiresAt !== null ? (
                        <span className={`${styles.badge} ${styles.badgeSet}`}>지정</span>
                      ) : it.autoDeletes ? (
                        <span className={styles.badge}>예식+3일</span>
                      ) : (
                        <span className={`${styles.badge} ${styles.badgeKeep}`}>자동삭제 제외</span>
                      )}
                      {editing && (
                        <div className={styles.expiryEditRow}>
                          <input
                            className={styles.expiryInput}
                            type="datetime-local"
                            value={expiryEdit.value}
                            onChange={(e) =>
                              setExpiryEdit({ slug: it.slug, value: e.target.value })
                            }
                          />
                          <button
                            className={`${styles.btn} ${styles.btnSmall}`}
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              const ms = fromKstInput(expiryEdit.value);
                              if (ms === null) {
                                showToast('날짜 형식이 올바르지 않아요');
                                return;
                              }
                              void patchExpiry(it.slug, ms);
                            }}
                          >
                            저장
                          </button>
                          <button
                            className={`${styles.btn} ${styles.btnSmall}`}
                            type="button"
                            disabled={busy}
                            onClick={() => void patchExpiry(it.slug, null)}
                          >
                            기본값
                          </button>
                          <button
                            className={`${styles.btn} ${styles.btnSmall}`}
                            type="button"
                            onClick={() => setExpiryEdit(null)}
                          >
                            취소
                          </button>
                        </div>
                      )}
                    </td>
                    <td>
                      <div className={styles.actions}>
                        <button
                          className={`${styles.btn} ${styles.btnSmall}`}
                          type="button"
                          onClick={() => void copyShare(it.slug)}
                        >
                          공유복사
                        </button>
                        <button
                          className={`${styles.btn} ${styles.btnSmall}`}
                          type="button"
                          disabled={busy}
                          onClick={() => void openAdminEdit(it.slug)}
                        >
                          수정
                        </button>
                        {!editing && (
                          <button
                            className={`${styles.btn} ${styles.btnSmall}`}
                            type="button"
                            onClick={() =>
                              setExpiryEdit({
                                slug: it.slug,
                                value: toKstInput(it.effectiveExpiresAt ?? Date.now()),
                              })
                            }
                          >
                            만료수정
                          </button>
                        )}
                        <button
                          className={`${styles.btn} ${styles.btnSmall} ${styles.btnDanger}`}
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteTarget(it)}
                        >
                          삭제
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {deleteTarget && (
        <div className={styles.modalBackdrop} role="dialog" aria-modal="true">
          <div className={styles.modal}>
            <h2 className={styles.modalTitle}>청첩장을 삭제할까요?</h2>
            <p className={styles.modalBody}>
              <b>
                {deleteTarget.groomName} ♥ {deleteTarget.brideName}
              </b>{' '}
              ({deleteTarget.slug})
              <br />
              공유 링크가 즉시 닫히고 이미지까지 영구 삭제돼요. 되돌릴 수 없습니다.
            </p>
            <div className={styles.modalActions}>
              <button
                className={styles.btn}
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={busySlug === deleteTarget.slug}
              >
                취소
              </button>
              <button
                className={`${styles.btn} ${styles.btnDanger}`}
                type="button"
                disabled={busySlug === deleteTarget.slug}
                onClick={() => void doDelete(deleteTarget.slug)}
              >
                {busySlug === deleteTarget.slug ? '삭제 중…' : '삭제'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && <div className={styles.toast}>{toast}</div>}
    </main>
  );
}
