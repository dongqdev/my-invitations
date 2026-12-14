import Link from 'next/link';
import { JetBrains_Mono, Noto_Sans_KR, Nanum_Myeongjo } from 'next/font/google';
import styles from './page.module.css';
import CreateCtaButton from './CreateCtaButton';

// 개발자 감성(터미널·코드 에디터) 메인. 나머지 앱의 Noto Sans KR 본문 폰트는 그대로
// 쓰고, 코드/터미널용 모노스페이스(JetBrains Mono)와 청첩장 미리보기 카드용 명조
// (Nanum Myeongjo)를 CSS 변수로 함께 스코프한다.
const monoFont = JetBrains_Mono({
  variable: '--font-mono',
  subsets: ['latin'],
  weight: ['400', '500', '700'],
});

const sansFont = Noto_Sans_KR({
  variable: '--font-sans',
  subsets: ['latin'],
  weight: ['400', '500', '700'],
});

const serifFont = Nanum_Myeongjo({
  variable: '--font-serif',
  subsets: ['latin'],
  weight: ['400', '700', '800'],
});

// 코드 블록은 정적 장식이라 dangerouslySetInnerHTML로 구문 색상 span을 그대로 넣는다
// (JSX가 <pre> 안의 개행을 뭉개지 않도록). 사용자 입력이 섞이지 않는 고정 문자열이다.
const configCode = `<span class="${styles.ln}">1</span><span class="${styles.com}">// 사진과 정보만 채우면 끝.</span>
<span class="${styles.ln}">2</span><span class="${styles.kw}">export const</span> <span class="${styles.pn}">invite</span> <span class="${styles.pn}">=</span> {
<span class="${styles.ln}">3</span>  <span class="${styles.key}">groom</span><span class="${styles.pn}">:</span> <span class="${styles.str}">"이동규"</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">4</span>  <span class="${styles.key}">bride</span><span class="${styles.pn}">:</span> <span class="${styles.str}">"장지영"</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">5</span>  <span class="${styles.key}">date</span><span class="${styles.pn}">:</span>  <span class="${styles.str}">"2028-10-14"</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">6</span>  <span class="${styles.key}">venue</span><span class="${styles.pn}">:</span> <span class="${styles.str}">"서울 · 더채플"</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">7</span>  <span class="${styles.key}">photo</span><span class="${styles.pn}">:</span> <span class="${styles.str}">"./main.jpg"</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">8</span>}
<span class="${styles.ln}">9</span>
<span class="${styles.ln}">10</span><span class="${styles.pn}">invite</span><span class="${styles.pn}">.</span><span class="${styles.fn}">build</span>()<span class="${styles.cursor}"></span>`;

const featuresCode = `<span class="${styles.ln}">1</span><span class="${styles.kw}">const</span> <span class="${styles.pn}">features</span> <span class="${styles.pn}">=</span> {
<span class="${styles.ln}">2</span>  <span class="${styles.key}">customUrl</span><span class="${styles.pn}">:</span>   <span class="${styles.str}">"/i/dongq"</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">3</span>  <span class="${styles.key}">livePreview</span><span class="${styles.pn}">:</span> <span class="${styles.kw}">true</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">4</span>  <span class="${styles.key}">gallery</span><span class="${styles.pn}">:</span>     <span class="${styles.str}">"photos[]"</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">5</span>  <span class="${styles.key}">location</span><span class="${styles.pn}">:</span>    <span class="${styles.str}">"지도 + 오시는 길"</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">6</span>  <span class="${styles.key}">accounts</span><span class="${styles.pn}">:</span>    <span class="${styles.str}">"마음 전하실 곳"</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">7</span>  <span class="${styles.key}">mobile</span><span class="${styles.pn}">:</span>      <span class="${styles.str}">"first"</span><span class="${styles.pn}">,</span>
<span class="${styles.ln}">8</span>}`;

const buildLog = `<span class="${styles.g}">$</span> <span class="${styles.pr}">build</span> invitation
<span class="${styles.ok}">✓</span> cover      대표 사진 · 신랑 ♥ 신부 · 날짜
<span class="${styles.ok}">✓</span> greeting   모시는 글 · 혼주 소개
<span class="${styles.ok}">✓</span> countdown  예식까지 D-day
<span class="${styles.ok}">✓</span> calendar   예식 날짜 달력
<span class="${styles.ok}">✓</span> location   예식장 · 지도 · 오시는 길
<span class="${styles.ok}">✓</span> gallery    사진 갤러리
<span class="${styles.ok}">✓</span> contact    신랑 · 신부 · 혼주 연락처
<span class="${styles.ok}">✓</span> accounts   마음 전하실 곳 (계좌)
<span class="${styles.ok}">✓</span> guestbook  축하 전하기 (방명록)
<span class="${styles.dim}">—</span>  done in 0.3s → <span class="${styles.link}">invite.dongqdev.com/i/dongq</span>
<span class="${styles.g}">$</span> <span class="${styles.cursor}"></span>`;

export default function Home() {
  return (
    <div
      className={`${monoFont.variable} ${sansFont.variable} ${serifFont.variable} ${styles.site}`}
    >
      {/* NAV */}
      <nav className={styles.nav}>
        <div className={`${styles.wrap} ${styles.navrow}`}>
          <Link className={styles.brand} href="/">
            <span className={styles.pr}>~/</span>invite.dongqdev
          </Link>
          <div className={styles.navlinks}>
            <a className={styles.navlink} href="#flow">
              작동 방식
            </a>
            <a className={styles.navlink} href="#features">
              기능
            </a>
            <a className={styles.navlink} href="#build">
              빌드
            </a>
            <CreateCtaButton className={`${styles.btn} ${styles.btnPrimary}`}>
              청첩장 만들기
            </CreateCtaButton>
          </div>
        </div>
      </nav>

      {/* HERO */}
      <header className={styles.hero}>
        <div className={styles.wrap}>
          <h1 className={styles.title}>
            <span className={styles.pr}>&lt;/&gt;</span>개발자를 위한
            <br />
            모바일 청첩장
          </h1>
          <p className={styles.lead}>
            청첩장을 코드처럼 작성하고, 빌드하고, 나만의 주소로 배포하세요. 디자인 툴 없이 값만
            채우면 끝입니다.
          </p>
          <div className={styles.heroCtas}>
            <CreateCtaButton className={`${styles.btn} ${styles.btnPrimary} ${styles.btnLg}`}>
              $ 청첩장 만들기
            </CreateCtaButton>
            <a className={`${styles.btn} ${styles.btnGhost} ${styles.btnLg}`} href="#build">
              예시 열어보기
            </a>
          </div>

          <div className={`${styles.win} ${styles.ideSplit}`}>
            <div className={styles.editor}>
              <div className={styles.editorBar}>
                <span className={`${styles.dot} ${styles.d1}`} />
                <span className={`${styles.dot} ${styles.d2}`} />
                <span className={`${styles.dot} ${styles.d3}`} />
                <span className={styles.wintitle}>invitation.config.ts</span>
              </div>
              <pre className={styles.code} dangerouslySetInnerHTML={{ __html: configCode }} />
              <div className={styles.buildline}>
                <span className={styles.ok}>✓</span> built in 0.3s — invite.dongqdev.com/i/dongq 에
                배포됨
              </div>
            </div>
            {/* 실제 결과물(청첩장 카드)의 미니 미리보기. 예시 값이라 스크린리더에는 숨긴다. */}
            <div className={styles.previewPane} aria-hidden="true">
              <div className={styles.invCard}>
                <div className={styles.invPhoto}>
                  {/* 자유 라이선스(Unsplash License) 샘플 웨딩 사진 — 상업적 사용·크레딧 불필요.
                      앱 정적 자산(public/)에 번들해 핫링크 깨짐을 방지. 세로 카드 비율은 object-fit로 크롭. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className={styles.invPhotoImg} src="/wedding-sample.jpg" alt="" />
                </div>
                <div className={styles.invInfo}>
                  <span className={styles.invNames}>이동규 · 장지영</span>
                  <span className={styles.invRule} />
                  <span className={styles.invDate}>2028. 10. 14 SAT</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* WORKFLOW */}
      <section className={styles.band} id="flow">
        <div className={styles.wrap}>
          <div className={styles.sechead}>
            <h2 className={styles.h2}>
              익숙한 <span className={styles.prText}>write → build → deploy</span>
            </h2>
            <p className={styles.sub}>
              늘 하던 개발 흐름 그대로. 설정 파일을 채우고, 빌드하고, 링크를 공유하면 됩니다.
            </p>
          </div>
          <ol className={styles.flow}>
            <li className={styles.flowItem}>
              <div className={styles.stepmark}>step 1</div>
              <div className={styles.cmd}>
                <span className={styles.pr}>$</span> <span className={styles.arg}>write</span>
              </div>
              <h3 className={styles.h3}>정보를 입력</h3>
              <p className={styles.flowP}>
                신랑·신부 이름, 날짜, 장소, 사진. 필요한 값만 채우면 나머지는 기본값으로 완성됩니다.
              </p>
            </li>
            <li className={styles.flowItem}>
              <div className={styles.stepmark}>step 2</div>
              <div className={styles.cmd}>
                <span className={styles.pr}>$</span> <span className={styles.arg}>build</span>
              </div>
              <h3 className={styles.h3}>테마로 빌드</h3>
              <p className={styles.flowP}>
                테마를 고르면 모바일에 맞춘 청첩장이 즉시 렌더링됩니다. 입력하는 대로 미리보기가
                바뀝니다.
              </p>
            </li>
            <li className={styles.flowItem}>
              <div className={styles.stepmark}>step 3</div>
              <div className={styles.cmd}>
                <span className={styles.pr}>$</span> <span className={styles.arg}>deploy</span>
              </div>
              <h3 className={styles.h3}>주소로 배포</h3>
              <p className={styles.flowP}>
                나만의 URL로 발행하고 링크 하나만 공유하세요. 하객은 앱 설치 없이 바로 엽니다.
              </p>
            </li>
          </ol>
        </div>
      </section>

      {/* FEATURES */}
      <section className={`${styles.band} ${styles.featBand}`} id="features">
        <div className={styles.wrap}>
          <div className={styles.sechead}>
            <h2 className={styles.h2}>개발자가 좋아할 만한 것들</h2>
            <p className={styles.sub}>
              청첩장 하나에도 쓸 만한 것들을 담았습니다. 전부 기본 제공, 설정은 선택.
            </p>
          </div>
          <div className={styles.featGrid}>
            <pre className={styles.featObj} dangerouslySetInnerHTML={{ __html: featuresCode }} />
            <div className={styles.featList}>
              <div className={styles.featItem}>
                <h3 className={styles.featH3}>
                  나만의 주소 <span className={styles.featK}>customUrl</span>
                </h3>
                <p className={styles.featP}>
                  invite.dongqdev.com/i/dongq 처럼 원하는 슬러그로 발행합니다. 짧고 외우기 쉬운 링크
                  하나.
                </p>
              </div>
              <div className={styles.featItem}>
                <h3 className={styles.featH3}>
                  실시간 미리보기 <span className={styles.featK}>livePreview</span>
                </h3>
                <p className={styles.featP}>
                  값을 입력하는 순간 결과가 바뀝니다. 완성된 모습을 처음부터 끝까지 눈으로 보며
                  만듭니다.
                </p>
              </div>
              <div className={styles.featItem}>
                <h3 className={styles.featH3}>
                  예식장 지도 · 오시는 길 <span className={styles.featK}>location</span>
                </h3>
                <p className={styles.featP}>
                  지도와 지하철·버스·주차 안내를 한 곳에. 하객이 길을 헤매지 않습니다.
                </p>
              </div>
              <div className={styles.featItem}>
                <h3 className={styles.featH3}>
                  사진 갤러리 · 마음 전하실 곳{' '}
                  <span className={styles.featK}>gallery · accounts</span>
                </h3>
                <p className={styles.featP}>
                  여러 장의 사진과 혼주·신랑신부 계좌 안내까지. 전부 모바일에 맞춰 깔끔하게.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* BUILD LOG */}
      <section className={styles.band} id="build">
        <div className={styles.wrap}>
          <div className={styles.sechead}>
            <h2 className={styles.h2}>
              청첩장이 이렇게 <span className={styles.prText}>빌드</span>됩니다
            </h2>
            <p className={styles.sub}>
              입력한 값으로 필요한 섹션만 조립해 하나의 페이지로 발행합니다. 빠지는 항목은 자동으로
              생략됩니다.
            </p>
          </div>
          <div className={`${styles.win} ${styles.termWin}`}>
            <div className={styles.winbar}>
              <span className={`${styles.dot} ${styles.d1}`} />
              <span className={`${styles.dot} ${styles.d2}`} />
              <span className={`${styles.dot} ${styles.d3}`} />
              <span className={styles.wintitle}>build — invitation</span>
            </div>
            <pre className={styles.term} dangerouslySetInnerHTML={{ __html: buildLog }} />
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className={styles.finalCta}>
        <div className={styles.wrap}>
          <h2 className={styles.finalH2}>
            청첩장을 코드처럼,
            <br />
            5분이면 됩니다
          </h2>
          <p className={styles.finalP}>사진과 정보만 준비하세요. 나머지는 빌드가 합니다.</p>
          <CreateCtaButton className={`${styles.btn} ${styles.btnPrimary} ${styles.btnLg}`}>
            $ 청첩장 만들기
          </CreateCtaButton>
          <div className={styles.cmdline}>
            <span className={styles.pr}>~/</span>준비물: 사진 1장 · 이름 · 날짜 · 장소
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className={styles.footer}>
        <div className={`${styles.wrap} ${styles.footrow}`}>
          <Link className={styles.brand} href="/">
            <span className={styles.pr}>~/</span>invite.dongqdev
          </Link>
          <div className={styles.footlinks}>
            <Link className={styles.footlink} href="/create">
              만들기
            </Link>
            <a className={styles.footlink} href="#build">
              예시
            </a>
          </div>
          <span className={styles.foottag}>개발자를 위한 모바일 청첩장</span>
        </div>
      </footer>
    </div>
  );
}
