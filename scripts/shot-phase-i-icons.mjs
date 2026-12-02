// PROJECT 3 PHASE I — 아이콘 시트 스크린샷 (로컬 전용)
//   사용: node scripts/shot-phase-i-icons.mjs [출력폴더] [접두사]
//   현재 src/icons.js 를 그대로 불러와 73종을 48px·22px·16px 세 크기로 그린다.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import chromium from '/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js';
import puppeteer from '/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js';

const ROOT = '/workspace/drafts/diablo-survivor';
const OUT = process.argv[2] || '/workspace/reports/diablo-survivor-project3-phase-i';
const PREFIX = process.argv[3] || '';
const PORT = Number(process.env.DS_PORT || 5441);
fs.mkdirSync(OUT, { recursive: true });
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]) || '/';
  if (url === '/sheet') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(SHEET);
  }
  const file = path.join(ROOT, url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
  const buf = fs.readFileSync(file);
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
  res.end(buf);
});

const SHEET = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
  :root{--bg:#0b0807;--panel:#16100c;--line:#3a2a1d;--gold:#e8cf9f;--muted:#9c8a72}
  *{box-sizing:border-box}
  body{margin:0;background:radial-gradient(120% 80% at 50% 0%,#1c120c,#070504 70%);color:#e8d6b6;font-family:system-ui,'Noto Sans KR',sans-serif;padding:28px 32px 40px}
  h1{font-size:20px;margin:0 0 4px;color:#ffe0a8;letter-spacing:.06em}
  h2{font-size:13px;margin:26px 0 10px;color:#ffd79a;border-bottom:1px solid var(--line);padding-bottom:5px;letter-spacing:.08em}
  p.sub{margin:0;color:var(--muted);font-size:11px;line-height:1.6}
  .grid{display:grid;grid-template-columns:repeat(9,minmax(0,1fr));gap:8px}
  .cell{background:linear-gradient(180deg,#18110d,#0a0706);border:1px solid var(--line);border-radius:10px;padding:8px 4px 6px;text-align:center;min-width:0}
  .big{display:flex;justify-content:center;align-items:center;height:56px}
  .sizes{display:flex;justify-content:center;align-items:center;gap:8px;margin-top:3px}
  .slot{width:32px;height:32px;border-radius:7px;display:flex;align-items:center;justify-content:center;border:1px solid #3b2c1e;background:linear-gradient(180deg,rgba(30,21,15,.95),rgba(8,6,5,.95));box-shadow:inset 0 0 8px rgba(0,0,0,.65)}
  .slot.evo{border-color:#ffe6a8;box-shadow:0 0 10px rgba(255,210,120,.55),inset 0 0 8px rgba(255,190,90,.3)}
  .nm{font-size:10px;color:#e6d3b0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:4px}
  .id{font-size:8px;color:#7f6d57;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .evoflag{display:inline-block;font-size:8px;color:#ffe0a0;border:1px solid #6a5124;border-radius:6px;padding:0 4px;margin-left:3px}
  .note{margin-top:10px;color:#8c7a62;font-size:10px}
</style></head><body>
<h1>DARK SURVIVORS — PHASE I 아이콘 시스템</h1>
<p class="sub">73종 · 32×32 그리드 · 먹선 + 채움 · 초월은 같은 몸통 + 금빛 룬환/각성 형태</p>
<div id="body"></div>
<script type="module">
const { ICON_IDS, ICON_META, iconSvg } = await import('/src/icons.js?v=' + Date.now());
const groups = [
  ['일반 무기 18', ICON_IDS.filter(i=>i.startsWith('weapon.'))],
  ['초월 무기 18', ICON_IDS.filter(i=>i.startsWith('evo.'))],
  ['패시브 6', ICON_IDS.filter(i=>i.startsWith('passive.'))],
  ['직업 3', ICON_IDS.filter(i=>i.startsWith('class.'))],
  ['도전과제 20', ICON_IDS.filter(i=>i.startsWith('challenge.'))],
  ['금전·경험치 2 · 영구 강화 3 · 스테이지 3', ICON_IDS.filter(i=>/^(currency|upgrade|stage)\\./.test(i))],
];
const host = document.getElementById('body');
for (const [title, ids] of groups) {
  const h = document.createElement('h2'); h.textContent = title + ' — ' + ids.length; host.appendChild(h);
  const g = document.createElement('div'); g.className = 'grid'; host.appendChild(g);
  for (const id of ids) {
    const m = ICON_META[id];
    const isEvo = id.startsWith('evo.');
    const color = m.color;
    const cell = document.createElement('div'); cell.className = 'cell';
    cell.innerHTML = '<div class="big">' + iconSvg(id, color, 48) + '</div>' +
      '<div class="sizes"><span class="slot' + (isEvo?' evo':'') + '">' + iconSvg(id, color, 22, {evo:isEvo}) + '</span>' +
      '<span class="slot">' + iconSvg(id, color, 16) + '</span></div>' +
      '<div class="nm" title="' + m.name + '">' + m.name + (isEvo?'<span class="evoflag">초월</span>':'') + '</div>' +
      '<div class="id" title="' + id + '">' + id + '</div>';
    g.appendChild(cell);
  }
}
const note = document.createElement('div'); note.className='note';
note.textContent = '각 칸: 48px 원본 · 32px 슬롯 안 22px(HUD 무기) · 32px 슬롯 안 16px(도전과제·상점 크기)';
host.appendChild(note);
document.body.dataset.ready = '1';
</script></body></html>`;

await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
const browser = await puppeteer.launch({
  executablePath: '/workspace/.tmp/chromium',
  env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
  args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p3i-sheet-${process.pid}`],
  headless: 'shell',
});
const p = await browser.newPage();
p.on('console', (m) => console.log('PAGE', m.type(), m.text()));
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
p.on('requestfailed', (r) => console.log('REQFAIL', r.url(), r.failure()?.errorText));
await p.setViewport({ width: 1360, height: 1000, deviceScaleFactor: 2 });
await p.goto(`http://127.0.0.1:${PORT}/sheet`, { waitUntil: 'networkidle0' });
await p.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 30000 });
console.log('PAGE META', await p.evaluate(() => ({ n: document.querySelectorAll('.cell').length, first: document.querySelector('.cell .big svg')?.outerHTML.slice(0, 220), fist: [...document.querySelectorAll('.cell')].find(c=>c.textContent.includes('분노'))?.querySelector('.big svg')?.outerHTML.slice(0,260) })));
await new Promise((r) => setTimeout(r, 250));
await p.screenshot({ path: path.join(OUT, `${PREFIX}icons-all-73.png`), fullPage: true });
await p.screenshot({ path: '/workspace/tmp/sheet-live.png', fullPage: true });
console.log('wrote', path.join(OUT, `${PREFIX}icons-all-73.png`));
await browser.close();
server.close();
