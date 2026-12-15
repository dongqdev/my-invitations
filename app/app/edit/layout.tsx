import type { Metadata } from 'next';
import { JetBrains_Mono, Nanum_Myeongjo, Noto_Sans_KR } from 'next/font/google';
import styles from '../create/layout.module.css';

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
  title: '청첩장 수정',
  description: '관리 코드로 모바일 청첩장을 수정하세요.',
};

export default function EditLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${displayFont.variable} ${bodyFont.variable} ${monoFont.variable} ${styles.scope}`}
    >
      {children}
    </div>
  );
}
