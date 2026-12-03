// PROJECT 4 PHASE B — 타이포 스케일 토큰화 (1회성 편집 도구)
//   style.css 의 px 폰트 크기(≤11px)를 ASHCUT 토큰으로 바꾸고, 최소 11px 바닥을 만든다.
//   사용: node scripts/p4b-typescale.mjs [--dry]
import fs from 'node:fs';

const FILE = '/workspace/drafts/diablo-survivor/src/style.css';
const src = fs.readFileSync(FILE, 'utf8');
const dry = process.argv.includes('--dry');

const stats = new Map();
const out = src.replace(/font-size:\s*([\d.]+)px/g, (m, n) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return m;
  let rep = null;
  if (v <= 11) rep = 'font-size: var(--ds-fs-2xs)';
  else if (v === 11.5 || v === 12) rep = 'font-size: var(--ds-fs-xs)';
  else if (v === 12.5 || v === 13) rep = 'font-size: var(--ds-fs-sm)';
  if (!rep) return m;
  stats.set(`${n}px`, (stats.get(`${n}px`) || 0) + 1);
  return rep;
});

// 3차 텍스트 대비 상향(작은 글씨에서 4.5:1 아래로 떨어지던 색)
const COLORS = { '#8d7a60': '#a89478', '#8a7a61': '#a08a70', '#98836a': '#a89478' };
const out2 = out.replace(/#[0-9a-fA-F]{6}/g, (m) => COLORS[m.toLowerCase()] || m);

const sizes = [...stats.entries()].sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]));
console.log(sizes.map(([k, v]) => `${k} → ${v}건`).join('\n'));
const weird = [...out2.matchAll(/font-size:\s*([\d.]+)px/g)].map((m) => Number(m[1])).filter((v) => v < 11);
console.log(`치환 후 11px 미만 선언: ${weird.length}건`);
if (!dry) fs.writeFileSync(FILE, out2);
console.log(dry ? '(dry run)' : `저장 완료 — ${FILE}`);
