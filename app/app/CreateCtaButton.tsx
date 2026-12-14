'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, type ReactNode } from 'react';

/**
 * 랜딩의 "청첩장 만들기" CTA. 일반 1클릭은 그냥 /create로 이동한다. 단, **2초 이내 5번**
 * 연속 클릭하면 테스트 자동입력 모드를 발동한다 — sessionStorage에 `mi_test_autofill=1`
 * 플래그만 심고 /create로 이동하며, 이메일 인증 게이트는 그대로 통과를 요구한다(우회 없음).
 * 게이트 통과 후 위저드(InvitationEditor)가 이 플래그를 읽어 테스트 데이터로 폼을 채운다.
 *
 * 버스트를 세려면 첫 클릭에서 바로 이동하지 않고 짧게(NAV_DELAY_MS) 기다렸다 이동한다 —
 * 그 사이 5번째 클릭이 들어오면 즉시 테스트 모드로 이동한다. 모듈 수준 타임스탬프 배열을
 * 공유하므로 서로 다른 CTA 버튼(내비·히어로·하단)을 섞어 눌러도 합산된다.
 */
const WINDOW_MS = 2000;
const NEEDED_CLICKS = 5;
const NAV_DELAY_MS = 260;

let clickTimes: number[] = [];

export default function CreateCtaButton({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const navTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function navigate(test: boolean) {
    if (navTimer.current) {
      clearTimeout(navTimer.current);
      navTimer.current = null;
    }
    if (test) {
      try {
        sessionStorage.setItem('mi_test_autofill', '1');
      } catch {
        // sessionStorage 불가(프라이빗 모드 등)면 테스트 모드만 생략하고 일반 이동한다.
      }
    }
    router.push('/create');
  }

  function handleClick(event: React.MouseEvent<HTMLAnchorElement>) {
    // 새 탭/수정키·가운데 버튼 클릭은 네이티브 링크 기본 동작을 유지한다.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button === 1) {
      return;
    }
    event.preventDefault();
    const now = Date.now();
    clickTimes = clickTimes.filter((t) => now - t < WINDOW_MS);
    clickTimes.push(now);
    if (clickTimes.length >= NEEDED_CLICKS) {
      clickTimes = [];
      navigate(true);
      return;
    }
    if (navTimer.current) clearTimeout(navTimer.current);
    navTimer.current = setTimeout(() => navigate(false), NAV_DELAY_MS);
  }

  return (
    <Link href="/create" className={className} onClick={handleClick}>
      {children}
    </Link>
  );
}
