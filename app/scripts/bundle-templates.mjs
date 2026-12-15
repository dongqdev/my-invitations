// nerdkim-templates의 텍스트 템플릿(config.yaml·*.html·css/*.css·js/*.js)을 단일 TS 데이터
// 모듈(lib/nerdkim/templatesData.ts)로 인라인한다. Cloudflare Workers(unenv)는 런타임
// fs.readFile을 지원하지 않으므로, generateInvitation은 fs 대신 이 맵에서 템플릿을 읽는다.
// 템플릿을 수정하면 이 스크립트를 다시 돌린다: `node scripts/bundle-templates.mjs`
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tplDir = path.join(here, '..', 'lib', 'nerdkim-templates');
const out = path.join(here, '..', 'lib', 'nerdkim', 'templatesData.ts');

const files = [
  'config.yaml',
  'main.html',
  'developer.html',
  'terminal.html',
  'css/main.css',
  'css/developer.css',
  'css/terminal.css',
  'js/config.js',
  'js/private.js',
  'js/main.js',
  'js/developer.js',
  'js/terminal.js',
];

const entries = files
  .map((rel) => {
    const content = readFileSync(path.join(tplDir, rel), 'utf-8');
    return `  ${JSON.stringify(rel)}: ${JSON.stringify(content)},`;
  })
  .join('\n');

const banner =
  '// 자동 생성됨 — scripts/bundle-templates.mjs. 직접 편집 금지.\n' +
  '// nerdkim-templates 텍스트 템플릿을 인라인한 맵(Workers fs 미지원 대응).\n';

writeFileSync(
  out,
  `${banner}export const TEMPLATES: Record<string, string> = {\n${entries}\n};\n`,
);
console.log(`wrote ${out} (${files.length} files)`);
