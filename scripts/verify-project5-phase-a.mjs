// DARK SURVIVORS — PROJECT 5 PHASE A 검증 (마감 · PROJECT 4 미완료 11개 항목 근거)
//
//  확인하는 것
//   A. 버전·태그·백업 — package.json·lockfile 3.3.0, 로컬 태그 3종, v3.2.0 복구 커밋, 임시 스크립트 백업
//   B. 문서 동기화 — README v3.3.0, 세계관 문서, 에셋 출처(CREDITS)
//   C. 저장·안내 — 저장 스키마 v4, 저장 화면의 개인정보/로컬 저장 안내 문구
//   D. 구조 무변경 — index.html 캐논(주석·한글 문구 제외)이 PROJECT 3 기준과 동일
//   E. 접근성 — prefers-reduced-motion: reduce 에서 흔들림 기본 0%(저장값은 존중) · CSS 모션 1ms
//   F. 참고 수치 — render.js 의 Math.random 호출 수(렌더/전투 난수 분리 미완료 근거), PWA 미적용 상태
//
//  사용: DS_DIST=<디버그 빌드> node scripts/verify-project5-phase-a.mjs
//        (기본 DS_DIST=/workspace/drafts/diablo-survivor/dist-debug)
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = process.env.DS_DIST || path.join(ROOT, 'dist-debug');
const OUT = process.env.DS_OUT || '/workspace/reports/diablo-survivor-project5-phase-a';
fs.mkdirSync(OUT, { recursive: true });

const lines = [];
let pass = 0;
let fail = 0;
const note = (s) => { lines.push(s); console.log(s); };
const check = (label, cond, detail = '') => {
  const ok = !!cond;
  if (ok) pass++;
  else fail++;
  lines.push(`${ok ? 'PASS' : 'FAIL'} · ${label}${detail ? ` — ${detail}` : ''}`);
  console.log(`${ok ? 'PASS' : 'FAIL'} · ${label}${detail ? ` — ${detail}` : ''}`);
};
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const git = (cmd) => execSync(`git ${cmd}`, { cwd: ROOT, encoding: 'utf8' }).trim();

note('============================================');
note('PROJECT 5 PHASE A — 마감 · 11개 항목 점검');
note(`루트: ${ROOT}`);
note(`디버그 빌드: ${DIST}`);
note('============================================');

// ============================================================
note('\n===== A. 버전 · 태그 · 백업 =====');
{
  const pkg = JSON.parse(read('package.json'));
  check('A1 package.json version 3.3.0', pkg.version === '3.3.0', pkg.version);
  let lock = null;
  try { lock = JSON.parse(read('package-lock.json')); } catch {}
  check('A2 package-lock.json 존재 · 루트 version 3.3.0 · lockfileVersion 3', !!lock && lock.version === '3.3.0' && lock.lockfileVersion === 3 && lock.name === 'diablo-survivor', lock ? `${lock.name}@${lock.version} · v${lock.lockfileVersion} · ${Object.keys(lock.packages || {}).length}패키지` : '없음');

  const tags = git('tag -l').split('\n');
  check('A3 로컬 태그 v3.3.0 · v3.3.0-rc1 · v3.3.0-project5-baseline 존재', ['v3.3.0', 'v3.3.0-rc1', 'v3.3.0-project5-baseline'].every((t) => tags.includes(t)), `총 ${tags.length}개`);
  const v330 = git('rev-list -n1 v3.3.0');
  const vRC = git('rev-list -n1 v3.3.0-rc1');
  const vBase = git('rev-list -n1 v3.3.0-project5-baseline');
  const head = git('rev-parse HEAD');
  check('A4 v3.3.0 = baseline 태그(라이브 커밋) · v3.3.0-rc1은 그 직전 · PHASE A 작업이 HEAD에 있다', v330 === vBase && v330 !== vRC && v330 === '1411080bd2f8f1c2bcf92bdb48258babe428b4f5' && head !== v330, `v3.3.0 ${v330.slice(0, 7)} · rc1 ${vRC.slice(0, 7)} · HEAD ${head.slice(0, 7)}`);

  // v3.2.0 복구 수단: gh-pages 배포 커밋 + 로컬 태그
  let rollback = '';
  try { rollback = git('log --oneline -1 d07d54b'); } catch {}
  const ghHas = git('branch -a --contains d07d54b').includes('origin/gh-pages');
  check('A5 v3.2.0 라이브 복구 수단 — d07d54b가 origin/gh-pages 이력에 있고 로컬 태그가 있다', !!rollback && ghHas && tags.includes('v3.2.0-project4-baseline'), `d07d54b · v3.2.0-project4-baseline → ${git('rev-list -n1 v3.2.0-project4-baseline').slice(0, 7)}`);

  const backupDir = '/workspace/backups/diablo-survivor-v3.3.0-temp-scripts-2026-12-04';
  const want = ['debug-v26-hazard.mjs', 'shot-live-v26-home.mjs', 'shot-live-v26-play.mjs', 'shot-live-v26-queue.mjs', 'verify-live-v26.mjs'];
  const have = fs.existsSync(backupDir) ? fs.readdirSync(backupDir) : [];
  check('A6 임시 스크립트 5개가 백업 폴더에 있다', want.every((f) => have.includes(f)), `${have.length}개`);
  const untracked = git('status --porcelain --untracked-files=all').split('\n').filter((l) => l.startsWith('??')).map((l) => l.slice(3));
  check('A7 그 5개가 저장소 작업 트리에 남아 있지 않다', want.every((f) => !untracked.some((u) => u.endsWith('scripts/' + f))), untracked.length ? `미추적 ${untracked.length}건` : '미추적 0건');

  const storage = read('src/storage.js');
  const dataVersion = Number((storage.match(/export const DATA_VERSION = (\d+);/) || [])[1]);
  check('A8 저장 스키마 v4 유지(기존 세이브 호환 기준)', dataVersion === 4, `DATA_VERSION ${dataVersion}`);
}

// ============================================================
note('\n===== B. 문서 동기화 · 에셋 출처 =====');
{
  const readme = read('README.md');
  check('B1 README 제목이 v3.3.0', /^# .*v3\.3\.0/.test(readme.split('\n')[0]), readme.split('\n')[0]);
  check('B2 README에 v3.3.0 변경점 절이 있다', readme.includes('## v3.3.0 — UI/UX 전면 리뉴얼'));
  const lore = fs.existsSync(path.join(ROOT, 'docs/WORLD_LORE.md')) ? read('docs/WORLD_LORE.md') : '';
  check('B3 세계관·캐릭터 배경 문서 존재 · 3영웅·3전장·6군주 이름 포함', ['추적자', '서리술사', '광전사', '어둠의 숲', '지옥 성채', '잿빛 목초지', '라스', '벨로그', '카르가스', '사베른', '드라코스', '모르그'].every((n) => lore.includes(n)), `${lore.length}자`);
  check('B4 README가 세계관 문서를 가리킨다', readme.includes('docs/WORLD_LORE.md'));
  const credits = read('CREDITS.md');
  check('B5 CREDITS.md — 코드·이미지·사운드·폰트·IP 주의 항목이 모두 있다', ['## 코드', '## 이미지', '## 사운드', '## 폰트', '## 라이선스·IP 주의'].every((h) => credits.includes(h)));
  check('B6 CREDITS — 오디오 파일 0개 · 외부 폰트 없음 명시', credits.includes('오디오 파일 **0개**') && credits.includes('웹폰트 파일을 포함하지 않는다'));
}

// ============================================================
note('\n===== C. 저장 · 개인정보 안내 =====');
{
  const html = read('index.html');
  check('C1 계정 화면에 로컬 저장·서버 미전송·비밀번호 해시 안내가 있다', ['저장은 이 브라우저에만 있고 외부로 전송되지 않는다(비밀번호는 해시)', '외부로 전송되지 않는다(비밀번호는 해시)'].every((s) => read('src/main.js').includes(s)), 'setAcctMode 로그인·가입·관리 문구');
  check('C2 백업 안내 문구 유지(브라우저 데이터 삭제 · 비밀번호 미포함)', html.includes('브라우저 데이터를 지우면') && html.includes('비밀번호가 없다'));
}

// ============================================================
note('\n===== D. 구조 무변경(index.html 캐논) =====');
{
  const htmlCanon = (s) => s
    .replace(/<title>[^<]*<\/title>/, '<title></title>')
    .replace(/content="[^"]*"/g, 'content=""')
    .replace(/>[^<>]*[가-힣][^<>]*</g, '><');
  const maskLobby = (s) => s.replace(/<section id="screen-home"[\s\S]*?<\/section>/, '<section id="screen-home"></section>');
  let same = false;
  let detail = '';
  try {
    const base = execSync('git show 0a23635:index.html', { cwd: ROOT, encoding: 'utf8' });
    same = htmlCanon(maskLobby(read('index.html'))) === htmlCanon(maskLobby(base));
    detail = '0a23635(PROJECT 3 PHASE H 기준)과 동일';
  } catch (e) { detail = String(e.message).slice(0, 60); }
  check('D1 전투·모달 DOM 구조가 기준과 동일(한글 문구·주석 제외)', same, detail);
}

// ============================================================
note('\n===== E. 참고 수치 · PWA =====');
{
  const render = read('src/render.js');
  const randRender = (render.match(/Math\.random/g) || []).length;
  const fx = read('src/fx.js');
  check('E1 fx.js는 연출 전용 난수(fxRand)를 따로 쓴다 — 연출과 피해 판정 난수 분리(부분 완료)', fx.includes('export function fxRand()') && fx.includes('export const fxRandRange'));
  check('E2 render.js의 Math.random 호출 수(렌더 난수 분리 미완료 근거)', randRender > 0, `${randRender}회 — 화면 흔들림·부유물·메뉴 불씨`);
  const pwa = {
    manifest: fs.existsSync(path.join(ROOT, 'public/manifest.webmanifest')) || fs.existsSync(path.join(ROOT, 'public/manifest.json')),
    sw: fs.existsSync(path.join(ROOT, 'public/sw.js')) || fs.existsSync(path.join(ROOT, 'public/service-worker.js')),
  };
  check('E3 PWA는 아직 적용되지 않았다(검토만) — manifest·service worker 파일 없음', !pwa.manifest && !pwa.sw, `manifest ${pwa.manifest} · sw ${pwa.sw}`);
}

// ============================================================
// F. 브라우저 — 접근성(움직임 감소)
// ============================================================
note('\n===== F. 접근성 — prefers-reduced-motion (실제 브라우저) =====');
{
  const { default: http } = await import('node:http');
  const chromium = (await import('/workspace/.tmp/pptr/node_modules/@sparticuz/chromium/build/index.js')).default;
  const puppeteer = (await import('/workspace/.tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || '/').split('?')[0]).replace(/^\/diablo-survivor/, '') || '/';
    const file = path.join(DIST, url === '/' ? 'index.html' : url);
    if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return res.writeHead(404).end('not found');
    const buf = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-length': buf.length });
    res.end(buf);
  });
  const PORT = Number(process.env.DS_PORT || 5391);
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const browser = await puppeteer.launch({
    executablePath: '/workspace/.tmp/chromium',
    env: { ...process.env, HOME: '/workspace/.tmp', TMPDIR: '/workspace/.tmp', LD_LIBRARY_PATH: ['/workspace/.tmp/al2023/lib', '/workspace/.tmp/chromium-tmp', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') },
    args: [...chromium.args, '--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--mute-audio', `--user-data-dir=/workspace/.tmp/chrome-profile-p5a-${process.pid}`],
    headless: 'shell',
  });

  async function open({ reduce, prefs }) {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    if (reduce) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.evaluateOnNewDocument((p) => {
      try {
        localStorage.clear();
        if (p) localStorage.setItem('diablo-survivor-fx-prefs', JSON.stringify({ shakePct: p }));
      } catch {}
    }, prefs);
    await page.goto(`http://127.0.0.1:${PORT}/diablo-survivor/`, { waitUntil: 'networkidle0' });
    await page.waitForFunction(() => document.body.dataset.ready === '1', { timeout: 60000 });
    const out = await page.evaluate(() => ({
      rm: window.__ds.reducedMotion(),
      scale: window.__ds.game.shakeScale,
      btnMotion: getComputedStyle(document.querySelector('.btn-primary')).transitionDuration,
      stored: (() => { try { return localStorage.getItem('diablo-survivor-fx-prefs'); } catch { return null; } })(),
    }));
    await page.close();
    return out;
  }

  const normal = await open({ reduce: false });
  check('F1 기본(움직임 감소 아님) — 흔들림 100%', normal.rm.reduce === false && normal.rm.shakePct === 100, JSON.stringify(normal.rm));

  const reduced = await open({ reduce: true });
  check('F2 움직임 감소 + 저장값 없음 — 흔들림 기본 0%', reduced.rm.reduce === true && reduced.rm.shakePct === 0 && reduced.scale === 0, JSON.stringify(reduced.rm) + ` · scale ${reduced.scale}`);
  check('F3 움직임 감소 — CSS 전환도 1ms로 줄어든다', /^0\.001s|1ms/.test(String(reduced.btnMotion)), reduced.btnMotion);

  const kept = await open({ reduce: true, prefs: 70 });
  check('F4 움직임 감소라도 사용자가 고른 값(70%)은 덮어쓰지 않는다', kept.rm.shakePct === 70 && Math.abs(kept.scale - 0.7) < 1e-6, JSON.stringify(kept.rm));

  await browser.close();
  server.closeAllConnections?.();
  server.close();
}

note(`\n결과: ${fail === 0 ? 'ALL PASS' : 'FAIL 있음'} — PASS ${pass} / FAIL ${fail}`);
fs.writeFileSync(path.join(OUT, 'verify-project5-phase-a.log'), lines.join('\n') + '\n');
console.log('보고서:', path.join(OUT, 'verify-project5-phase-a.log'));
setTimeout(() => process.exit(fail ? 1 : 0), 80);
