import type { Metadata } from 'next';
import { JetBrains_Mono, Nanum_Myeongjo, Noto_Sans_KR } from 'next/font/google';
import styles from './layout.module.css';

// 랜딩(홈)과 같은 개발자/터미널 디자인 언어로 통일한다 — 본문은 Noto Sans KR,
// 코드/라벨/버튼은 JetBrains Mono, 청첩장 카드류 장식에만 Nanum Myeongjo 명조.
const displayFont = Nanum_Myeongjo({
  variable: '--font-display',
  subsets: ['latin'],
  weight: ['400', '700', '800'],
});

const bodyFont = Noto_Sans_KR({
  variable: '--font-body',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

const monoFont = JetBrains_Mono({
  variable: '--font-mono',
  subsets: ['latin'],
  weight: ['400', '500', '700'],
});

export const metadata: Metadata = {
  title: '청첩장 만들기',
  description: '모바일 청첩장에 담길 정보를 입력하세요.',
};

export default function CreateLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${displayFont.variable} ${bodyFont.variable} ${monoFont.variable} ${styles.scope}`}
    >
      {children}
    </div>
  );
}
