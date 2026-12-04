// 다크 서바이버스 — 게임 데이터 (영웅 · 직업별 고유 스킬 · 패시브 · 몬스터 · 스테이지)

export const HEROES = [
  {
    id: 'amazon',
    enabled: true,
    name: '추적자',
    title: '바람의 사냥꾼',
    img: 'assets/hero/amazon-portrait.webp',
    walkImg: 'assets/hero-amazon-walk.png',
    weapon: 'multiShot',
    hp: 104,
    speed: 222,
    dmg: 1.0,
    pickup: 92,
    aura: '#9be08a',
    perk: '이동속도 +8% · 화살 관통',
  },
  {
    id: 'sorceress',
    enabled: true,
    name: '서리술사',
    title: '얼음의 현자',
    img: 'assets/hero/sorceress-portrait.webp',
    walkImg: 'assets/hero-sorceress-walk.png',
    weapon: 'frozenOrb',
    hp: 88,
    speed: 206,
    dmg: 1.14,
    pickup: 98,
    aura: '#7fc8ff',
    perk: '공격력 +14% · 냉기 숙련',
  },
  {
    id: 'barbarian',
    enabled: true,
    name: '광전사',
    title: '분노의 전사',
    img: 'assets/hero/barbarian-portrait.webp',
    walkImg: 'assets/hero-barbarian-walk.png',
    weapon: 'whirlwind',
    hp: 150,
    speed: 198,
    dmg: 1.02,
    pickup: 88,
    aura: '#ffa04d',
    perk: '최대체력 +50 · 강인한 몸',
  },
  {
    id: 'paladin',
    enabled: false,
    name: '성기사',
    title: '빛의 서약',
    img: 'assets/hero-paladin.png',
    walkImg: 'assets/hero-paladin-walk.png',
    weapon: 'blessedHammer',
    hp: 118,
    speed: 202,
    dmg: 1.05,
    pickup: 94,
    aura: '#ffe08a',
    perk: '초당 재생 +0.8 · 신성한 빛',
  },
  {
    id: 'necromancer',
    enabled: false,
    name: '강령술사',
    title: '죽음의 지배자',
    img: 'assets/hero-necromancer.png',
    walkImg: 'assets/hero-necromancer-walk.png',
    weapon: 'boneSpear',
    hp: 104,
    speed: 204,
    dmg: 1.08,
    pickup: 112,
    aura: '#b98cff',
    perk: '보석 흡수 범위 +35% · 뼈의 지배',
  },
];

// ---------- v2.7.0 초기 출시 콘텐츠 — 활성 직업 3종 ----------
// 초기 출시에서는 추적자·서리술사·광전사만 선택할 수 있다.
// 비활성 직업(성기사·강령술사)의 능력치·고유 스킬·무기·초월 진화·패시브 효과(성기사 초당 재생 등)와
// 직업 ID는 지우지 않고 그대로 보존한다. 재활성화는 아래 enabled 값만 true로 바꾸면 된다.
export const heroById = (id) => HEROES.find((h) => h.id === id) || null;

// 'active' = v2.7.0 출시 콘텐츠(직업 3종) · 'all' = 데이터 무결성 검증용(직업 5종, 검증 스크립트 전용)
let contentMode = 'active';
export const contentModeOf = () => contentMode;
export const setContentMode = (mode) => {
  contentMode = mode === 'all' ? 'all' : 'active';
  return contentMode;
};

export const isHeroEnabled = (id) => {
  const h = heroById(id);
  if (!h) return false;
  return contentMode === 'all' ? true : h.enabled !== false;
};
/** enabled 플래그만으로 활성 목록을 계산한다 — 재활성화 로직의 단일 기준 */
export const heroesWhereEnabled = (list = HEROES) => list.filter((h) => h.enabled !== false);
export const activeHeroes = () => HEROES.filter((h) => isHeroEnabled(h.id));
export const ACTIVE_HEROES = heroesWhereEnabled(HEROES);
export const ACTIVE_HERO_IDS = ACTIVE_HEROES.map((h) => h.id);
export const DEFAULT_HERO_ID = ACTIVE_HEROES.length ? ACTIVE_HEROES[0].id : HEROES[0].id;
// (참고) 패시브 연결표는 아래 WEAPONS 정의 뒤 `passivePairs` 참고 — v2.8.4에서 3/3/3/3/3/3으로 정리했다.
/** 비활성 직업이 선택·저장돼 있으면 활성 직업(첫 번째)으로 안전하게 바꾼다 */
export const resolveHeroId = (id) => (isHeroEnabled(id) ? id : DEFAULT_HERO_ID);

// ---------- 직업별 고유 스킬 (각 직업 4종 + 전용 초월 진화) ----------
// levels[0] = Lv.1 … levels[4] = Lv.5, evoStats = 초월 성능
// owner: 이 스킬의 직업. 레벨업·보물상자 카드에는 현재 직업(owner)의 스킬만 등장한다.
export const WEAPONS = {
  // ===== 🏹 추적자 =====
  multiShot: {
    id: 'multiShot',
    owner: 'amazon',
    name: '갈래 사격',
    kind: '화살',
    icon: 'fanArrow',
    color: '#9be08a',
    flavor: '부채꼴로 화살을 흩뿌려 사방의 악마를 꿰뚫는다.',
    passive: 'projectiles',
    evo: { id: 'windforceStorm', name: '천둥깃 폭풍', color: '#a8ffcc', flavor: '폭풍의 바람이 수십 갈래 화살이 되어 쏟아진다.' },
    levels: [
      { dmg: 20, cd: 0.92, count: 3, spread: 0.3, pierce: 2, speed: 640 },
      { dmg: 23, cd: 0.84, count: 4, spread: 0.34, pierce: 2, speed: 660 },
      { dmg: 26, cd: 0.76, count: 5, spread: 0.38, pierce: 2, speed: 690 },
      { dmg: 29, cd: 0.68, count: 6, spread: 0.42, pierce: 3, speed: 720 },
      { dmg: 33, cd: 0.6, count: 7, spread: 0.46, pierce: 3, speed: 760 },
    ],
    evoStats: { dmg: 46, cd: 0.36, count: 13, spread: 0.72, pierce: 4, speed: 920 },
  },
  lightningFury: {
    id: 'lightningFury',
    owner: 'amazon',
    name: '뇌창 폭풍',
    kind: '번개',
    icon: 'javelin',
    color: '#c9b6ff',
    flavor: '자벨린을 던져 꽂히면 번개 창이 갈라져 주변을 태운다.',
    // v2.8.4 PHASE B — 신속 → 영혼 자석. 사거리 980의 최장거리 견제기라 처치가 화면 밖에서 일어나고,
    // 보석이 멀리 떨어져 떨어진다. 흡수 범위(+18%/Lv)가 이 무기의 실제 손실(멀리 떨어진 보석)을 직접 줄여 준다.
    passive: 'magnet',
    evo: { id: 'titanRevenge', name: '뇌창의 복수', color: '#e4d8ff', flavor: '티탄의 창이 폭풍을 부르고, 번개가 사방으로 갈라진다.' },
    levels: [
      { dmg: 26, cd: 1.55, speed: 900, pierce: 3, split: 6, splitDmg: 0.7, splitRange: 230 },
      { dmg: 31, cd: 1.42, speed: 910, pierce: 3, split: 7, splitDmg: 0.72, splitRange: 245 },
      { dmg: 37, cd: 1.3, speed: 920, pierce: 4, split: 8, splitDmg: 0.75, splitRange: 260 },
      { dmg: 44, cd: 1.18, speed: 930, pierce: 4, split: 9, splitDmg: 0.78, splitRange: 275 },
      { dmg: 52, cd: 1.06, speed: 940, pierce: 5, split: 10, splitDmg: 0.82, splitRange: 290 },
    ],
    // PHASE E — 피해량은 그대로 두고 분열 수 +1 · 분열 범위 +30: 긴 사거리의 '번개 확산' 역할을 강화.
    evoStats: { dmg: 86, cd: 0.68, speed: 1000, pierce: 4, split: 15, splitDmg: 0.95, splitRange: 340 },
  },
  guidedArrow: {
    id: 'guidedArrow',
    owner: 'amazon',
    // v2.8.2 — 추적자 6종 재편: '유도 화살' 역할은 관통 사격·회전 표창이 이어받는다.
    // 데이터(levels·evoStats·evo·passive)와 공격 로직(weapons.js case)은 그대로 보존하고 플래그만 끈다.
    enabled: false,
    name: '추적 사격',
    kind: '화살',
    icon: 'homingArrow',
    color: '#ffe0a0',
    flavor: '가장 위협적인 적을 끝까지 쫓아 꽂히는 유도 화살.',
    passive: 'attackPower',
    evo: { id: 'homingStorm', name: '추적 폭풍', color: '#fff3c0', flavor: '수많은 화살이 살아 있는 것처럼 적을 뒤쫓는다.' },
    levels: [
      { dmg: 24, cd: 1.05, count: 1, speed: 540, homing: 3.4, pierce: 1 },
      { dmg: 28, cd: 0.97, count: 1, speed: 550, homing: 3.8, pierce: 2 },
      { dmg: 33, cd: 0.88, count: 2, speed: 560, homing: 4.2, pierce: 2 },
      { dmg: 39, cd: 0.8, count: 2, speed: 580, homing: 4.6, pierce: 3 },
      { dmg: 46, cd: 0.72, count: 3, speed: 600, homing: 5.0, pierce: 3 },
    ],
    evoStats: { dmg: 68, cd: 0.4, count: 5, speed: 760, homing: 6.4, pierce: 4 },
  },
  immolationArrow: {
    id: 'immolationArrow',
    owner: 'amazon',
    // v2.8.2 — '폭발 화살' 역할은 확산탄이 이어받는다. 데이터·로직 보존, 플래그만 끈다.
    enabled: false,
    name: '불꽃 사격',
    kind: '화염',
    icon: 'fireArrow',
    color: '#ff9a52',
    flavor: '폭발하는 화살이 착탄 지점에 불길을 남긴다.',
    passive: 'attackPower',
    evo: { id: 'phoenixStorm', name: '불사조 화염폭풍', color: '#ffb870', flavor: '불사조의 날개가 불꽃이 되어 지옥을 태운다.' },
    levels: [
      { dmg: 32, cd: 1.7, count: 1, radius: 78, burn: 2.2, speed: 560, pierce: 1 },
      { dmg: 38, cd: 1.55, count: 1, radius: 84, burn: 2.4, speed: 570, pierce: 1 },
      { dmg: 45, cd: 1.4, count: 2, radius: 90, burn: 2.6, speed: 580, pierce: 1 },
      { dmg: 53, cd: 1.26, count: 2, radius: 96, burn: 2.8, speed: 590, pierce: 2 },
      { dmg: 62, cd: 1.12, count: 3, radius: 104, burn: 3.0, speed: 600, pierce: 2 },
    ],
    evoStats: { dmg: 96, cd: 0.74, count: 3, radius: 140, burn: 4.0, speed: 700, pierce: 3 },
  },
  // ---- v2.8.2 신규 4종 (추적자) ----
  // 회전 표창 — 기본 공격부터 나갔다 돌아오는 왕복 투척(방향별 대상 1회 = 최대 2타).
  // 초월(귀환하는 칼날): 표창 수는 그대로 두고 '관통 + 복귀 피해'를 올려 DPS 폭증을 막는다(복귀 배율 backMul).
  returningChakram: {
    id: 'returningChakram',
    owner: 'amazon',
    name: '회전 표창',
    kind: '투척',
    icon: 'chakram',
    color: '#7fe6d0',
    flavor: '회전하는 칼날이 적을 베고, 시전자에게 되돌아오며 등을 한 번 더 가른다.',
    passive: 'moveSpeed',
    evo: { id: 'returningBlades', name: '귀환하는 칼날', color: '#c9fff0', flavor: '수많은 칼날이 돌아오는 길까지 적을 갈라놓는다.' },
    levels: [
      { dmg: 21, cd: 1.35, count: 1, pierce: 6, speed: 600, out: 0.4, back: 0.9, life: 1.4 },
      { dmg: 25, cd: 1.26, count: 1, pierce: 7, speed: 610, out: 0.41, back: 0.9, life: 1.4 },
      { dmg: 29, cd: 1.17, count: 1, pierce: 8, speed: 620, out: 0.43, back: 0.9, life: 1.4 },
      { dmg: 33, cd: 1.06, count: 2, pierce: 9, speed: 630, out: 0.44, back: 0.9, life: 1.4 },
      { dmg: 38, cd: 0.95, count: 2, pierce: 10, speed: 640, out: 0.46, back: 0.9, life: 1.4 },
    ],
    // PHASE E — 피해 비중 0.2%(장착 대비 최하위). 피해량은 그대로 두고 "많이 꿰뚤고 더 자주 돌아오게" 조정:
    //   관통 +1~2 · 비행 속도 +80 · 나가기 시간 단축(0.46→0.40)으로 왕복 주기를 줄였다.
    // v2.8.5 PHASE D — 18종 중 선택 가치 최하위(피해 비중 0.7%). 피해 +17%·복귀 배율 1.25.
    evoStats: { dmg: 54, cd: 0.82, count: 2, pierce: 6, speed: 620, out: 0.6, back: 0.95, backMul: 1.25, life: 1.5 },
  },
  // 확산탄 — 적 명중 시 폭발 + 사방 파편(기존 pr.boom · pr.shatter 재사용). 초월(파쇄 폭풍): 폭발 범위·파편 강화.
  // 파편은 재분열·재폭발 필드가 없어 무한 연쇄가 불가능하고, 생성 수는 fragments 상한으로 제한한다.
  shardburst: {
    id: 'shardburst',
    owner: 'amazon',
    name: '확산탄',
    kind: '화염',
    icon: 'shrapnel',
    color: '#ffd06a',
    flavor: '화살이 꽂히는 순간 터지고, 파편이 사방으로 튀어 무리를 찢는다.',
    passive: 'projectiles',
    evo: { id: 'shatterStorm', name: '파쇄 폭풍', color: '#ffe9a8', flavor: '폭발이 연달아 일어나고, 파편이 폭풍처럼 몰아친다.' },
    levels: [
      { dmg: 34, cd: 1.7, count: 1, pierce: 1, speed: 620, radius: 86, boomMul: 0.9, fragments: 8, fragMul: 0.42, fragSpeed: 320, fragLife: 0.6 },
      { dmg: 40, cd: 1.6, count: 1, pierce: 1, speed: 630, radius: 92, boomMul: 0.9, fragments: 8, fragMul: 0.43, fragSpeed: 325, fragLife: 0.62 },
      { dmg: 47, cd: 1.5, count: 1, pierce: 1, speed: 640, radius: 98, boomMul: 0.92, fragments: 9, fragMul: 0.44, fragSpeed: 330, fragLife: 0.64 },
      { dmg: 55, cd: 1.4, count: 2, pierce: 1, speed: 650, radius: 104, boomMul: 0.94, fragments: 9, fragMul: 0.45, fragSpeed: 335, fragLife: 0.66 },
      { dmg: 64, cd: 1.3, count: 2, pierce: 1, speed: 660, radius: 110, boomMul: 0.95, fragments: 10, fragMul: 0.45, fragSpeed: 340, fragLife: 0.68 },
    ],
    evoStats: { dmg: 96, cd: 0.95, count: 2, pierce: 1, speed: 760, radius: 150, boomMul: 1.0, fragments: 14, fragMul: 0.55, fragSpeed: 400, fragLife: 0.78 },
  },
  // 화살비 — 가장 밀집한 지역에 화살이 쏟아지는 지속형 낙하 공격(telegraphs + hazards 재사용).
  // 초월(하늘의 장송곡): 범위·지속 시간·낙하 빈도를 모두 강화. 장판은 동시 3개로 제한한다(zoneMax).
  arrowstorm: {
    id: 'arrowstorm',
    owner: 'amazon',
    name: '화살비',
    kind: '화살',
    icon: 'arrowRain',
    color: '#b9e0ff',
    flavor: '가장 밀집한 곳의 하늘이 열리고, 화살이 비처럼 쏟아진다.',
    passive: 'magnet',
    evo: { id: 'skyRequiem', name: '하늘의 장송곡', color: '#e8f6ff', flavor: '하늘 전체가 장송곡을 울리며 끝없이 화살을 내린다.' },
    levels: [
      { dmg: 14, cd: 2.8, radius: 130, duration: 2.2, tickEvery: 0.4, arrows: 6, zoneMax: 3 },
      { dmg: 16, cd: 2.65, radius: 140, duration: 2.4, tickEvery: 0.38, arrows: 6, zoneMax: 3 },
      { dmg: 19, cd: 2.5, radius: 150, duration: 2.6, tickEvery: 0.36, arrows: 7, zoneMax: 3 },
      { dmg: 22, cd: 2.35, radius: 158, duration: 2.8, tickEvery: 0.34, arrows: 8, zoneMax: 3 },
      { dmg: 25, cd: 2.2, radius: 165, duration: 3.0, tickEvery: 0.32, arrows: 9, zoneMax: 3 },
    ],
    evoStats: { dmg: 38, cd: 1.5, radius: 195, duration: 3.6, tickEvery: 0.24, arrows: 14, zoneMax: 3 },
  },
  // 관통 사격 — 화면 끝까지 날아가는 단일 직선 화살. 관통 1회마다 피해 +15%(상한 1.6배, 무한 증가 없음).
  // 좁은 범위에 집중되는 대신 정확도가 100%라 단독 보스전 기본 화력이 가장 안정적이다(보고서 §수치 근거).
  piercer: {
    id: 'piercer',
    owner: 'amazon',
    name: '관통 사격',
    kind: '화살',
    icon: 'piercer',
    color: '#ffe9a0',
    flavor: '한 발의 긴 화살이 일직선의 모든 것을 꿰뚫고 지나간다.',
    passive: 'attackPower',
    evo: { id: 'arrowOfTheEnd', name: '종말의 화살', color: '#fff6cf', flavor: '종말을 부르는 화살이 전장을 가르고, 지나는 것을 모두 지운다.' },
    levels: [
      { dmg: 96, cd: 1.0, pierce: 8, speed: 1100, r: 9, life: 1.1, grow: 0.2, growCap: 1.9 },
      { dmg: 110, cd: 0.94, pierce: 8, speed: 1120, r: 9, life: 1.12, grow: 0.2, growCap: 1.9 },
      { dmg: 126, cd: 0.88, pierce: 9, speed: 1140, r: 10, life: 1.14, grow: 0.2, growCap: 1.9 },
      { dmg: 140, cd: 0.82, pierce: 9, speed: 1160, r: 10, life: 1.16, grow: 0.2, growCap: 1.9 },
      { dmg: 156, cd: 0.76, pierce: 10, speed: 1180, r: 11, life: 1.2, grow: 0.2, growCap: 1.9 },
    ],
    // PHASE E — 기여 2.8%(장딘 대상 획득 대비 낮음). 피해량은 그대로 두고
    //   관통 성장을 +15%→+20%(상한 1.9배)로 올려 "직선으로 많을 꿰뚤 때" 보상이 커지게 했다.
    evoStats: { dmg: 252, cd: 0.58, pierce: 14, speed: 1280, r: 11, life: 1.35, grow: 0.2, growCap: 1.9 },
  },

  // ===== ❄️ 서리술사 =====
  frozenOrb: {
    id: 'frozenOrb',
    owner: 'sorceress',
    name: '얼음 구체',
    kind: '냉기',
    icon: 'orb',
    color: '#8fd8ff',
    flavor: '회전하는 얼음 구체가 파편을 흩뿌리며 적을 얼린다.',
    passive: 'attackPower',
    evo: { id: 'eternalWinter', name: '영원한 겨울', color: '#d6f3ff', flavor: '천지가 얼어붙고, 모든 것이 멈춘다.' },
    levels: [
      { dmg: 16, cd: 1.5, count: 1, speed: 280, pierce: 99, radius: 15, shards: 2, shardDmg: 0.5, shardEvery: 0.11, slow: 0.42, slowDur: 1.6, life: 1.4 },
      { dmg: 19, cd: 1.38, count: 1, speed: 290, pierce: 99, radius: 16, shards: 2, shardDmg: 0.56, shardEvery: 0.1, slow: 0.46, slowDur: 1.8, life: 1.5 },
      { dmg: 22, cd: 1.26, count: 2, speed: 300, pierce: 99, radius: 17, shards: 3, shardDmg: 0.58, shardEvery: 0.09, slow: 0.5, slowDur: 2.0, life: 1.6 },
      { dmg: 26, cd: 1.14, count: 2, speed: 310, pierce: 99, radius: 18, shards: 3, shardDmg: 0.62, shardEvery: 0.085, slow: 0.54, slowDur: 2.2, life: 1.7 },
      { dmg: 30, cd: 1.02, count: 2, speed: 320, pierce: 99, radius: 19, shards: 4, shardDmg: 0.66, shardEvery: 0.08, slow: 0.58, slowDur: 2.4, life: 1.8 },
    ],
    evoStats: { dmg: 44, cd: 0.66, count: 2, speed: 330, pierce: 99, radius: 26, shards: 5, shardDmg: 0.8, shardEvery: 0.06, slow: 0.72, slowDur: 3, freeze: 0.4, life: 2.0 },
  },
  blizzard: {
    id: 'blizzard',
    owner: 'sorceress',
    name: '서리 폭풍',
    kind: '냉기',
    icon: 'blizzard',
    color: '#b9e8ff',
    flavor: '하늘에서 얼음 폭풍이 쏟아져 무리를 얼려 버린다.',
    passive: 'attackSpeed',
    evo: { id: 'absoluteZero', name: '절대영도', color: '#e8fbff', flavor: '모든 열이 사라지고, 지옥마저 얼어붙는다.' },
    levels: [
      { dmg: 12, cd: 2.4, radius: 120, duration: 2.0, tickEvery: 0.42, slow: 0.5, slowDur: 1.2, icicles: 6 },
      { dmg: 14, cd: 2.24, radius: 126, duration: 2.1, tickEvery: 0.4, slow: 0.52, slowDur: 1.3, icicles: 7 },
      { dmg: 16, cd: 2.08, radius: 132, duration: 2.2, tickEvery: 0.38, slow: 0.54, slowDur: 1.4, icicles: 8 },
      { dmg: 18, cd: 1.92, radius: 138, duration: 2.3, tickEvery: 0.36, slow: 0.56, slowDur: 1.5, icicles: 9 },
      { dmg: 22, cd: 1.76, radius: 144, duration: 2.4, tickEvery: 0.34, slow: 0.58, slowDur: 1.6, icicles: 10 },
    ],
    evoStats: { dmg: 30, cd: 1.0, radius: 190, duration: 2.8, tickEvery: 0.26, slow: 0.72, slowDur: 2.2, icicles: 16, freeze: 0.25 },
  },
  chainLightning: {
    id: 'chainLightning',
    owner: 'sorceress',
    name: '연쇄 번개',
    kind: '번개',
    icon: 'bolt',
    color: '#b9a6ff',
    flavor: '번개가 적을 옮겨가며 연쇄로 태운다.',
    passive: 'attackSpeed',
    evo: { id: 'stormLord', name: '폭풍의 군주', color: '#d9ccff', flavor: '폭풍이 하늘을 갈라 두 갈래로 내리친다.' },
    levels: [
      { dmg: 24, cd: 1.6, chains: 5, range: 340, jump: 215 },
      { dmg: 29, cd: 1.45, chains: 6, range: 360, jump: 225 },
      { dmg: 34, cd: 1.3, chains: 7, range: 385, jump: 235 },
      { dmg: 40, cd: 1.15, chains: 8, range: 410, jump: 245 },
      { dmg: 48, cd: 1.0, chains: 9, range: 440, jump: 255 },
    ],
    // v2.8.5 PHASE D — 단일 표적에서 Lv.5 48 DPS(비CC 무기 최하위). 기본 피해 +14%, 초월 72→78.
    // PHASE E — 피해량은 그대로 두고 연쇄 수 +2 · 도약 거리 +30: 무리 상대 기여(2.9%)를 올린다.
    evoStats: { dmg: 78, cd: 0.66, chains: 12, range: 490, jump: 285, beams: 2, stun: 0.45 },
  },
  meteor: {
    id: 'meteor',
    owner: 'sorceress',
    name: '유성 낙하',
    kind: '화염',
    icon: 'meteor',
    color: '#ff8a52',
    flavor: '불타는 운석이 무리 한가운데로 떨어진다.',
    passive: 'attackPower',
    evo: { id: 'talRasha', name: '용암의 심판', color: '#ffb46b', flavor: '심판의 불길이 하늘을 불태운다.' },
    levels: [
      { dmg: 52, cd: 2.4, count: 1, radius: 72, delay: 0.7 },
      { dmg: 64, cd: 2.15, count: 1, radius: 78, delay: 0.66 },
      { dmg: 78, cd: 1.9, count: 2, radius: 84, delay: 0.62 },
      { dmg: 94, cd: 1.68, count: 2, radius: 90, delay: 0.58 },
      { dmg: 112, cd: 1.45, count: 3, radius: 96, delay: 0.54 },
    ],
    // v2.8.5 PHASE D — 단일 1,936 · 6기 1,986(전 무기 1위, Lv.5의 7배). 초월 피해 −18%·불길 3.6→3.1.
    evoStats: { dmg: 160, cd: 0.92, count: 5, radius: 132, delay: 0.42, burn: 3.1 },
  },
  // ---- v2.8.3 신규 2종 (서리술사) ----
  // 파열 — 자기 중심 즉발 원형 폭발 + 빙결/둔화(근접 자폭·생존기).
  //   서리 폭풍(원거리 지정 지속 장판)와 역할이 겹치지 않도록 '내 발밑에서 터지는 서릿폭발'로 한정하고,
  //   남는 서리(field)는 초월에서만 2.4초로 짧게 남긴다(서리 폭풍 장판 2.0~2.8초와 범위·연출 모두 다름).
  //   자해 없음 — areaDamage는 적만 대상으로 하고 잔류 서리는 friendly:true.
  frostburst: {
    id: 'frostburst',
    owner: 'sorceress',
    name: '파열',
    kind: '냉기',
    icon: 'frostBurst',
    color: '#a8e4ff',
    flavor: '발밑의 공기가 갈라지며 서릿조각이 터져 나와, 붙어 온 적을 얼려 세운다.',
    passive: 'vitality',
    evo: { id: 'glacierBurst', name: '빙하의 파열', color: '#e2f8ff', flavor: '터져 나온 서리가 녹지 않고 남아, 밟은 자리마다 얼음이 갈라진다.' },
    levels: [
      { dmg: 40, cd: 3.0, radius: 142, freeze: 0.45, slow: 0.5, slowDur: 1.4, knock: 62, bossStunMul: 0.45, pull: 360, pullForce: 300 },
      { dmg: 46, cd: 2.85, radius: 150, freeze: 0.5, slow: 0.52, slowDur: 1.5, knock: 64, bossStunMul: 0.45, pull: 370, pullForce: 320 },
      { dmg: 54, cd: 2.7, radius: 158, freeze: 0.55, slow: 0.54, slowDur: 1.6, knock: 66, bossStunMul: 0.45, pull: 380, pullForce: 340 },
      { dmg: 62, cd: 2.55, radius: 168, freeze: 0.6, slow: 0.56, slowDur: 1.7, knock: 68, bossStunMul: 0.45, pull: 390, pullForce: 360 },
      { dmg: 72, cd: 2.4, radius: 178, freeze: 0.68, slow: 0.58, slowDur: 1.8, knock: 70, bossStunMul: 0.45, pull: 400, pullForce: 380 },
    ],
    // PHASE E — 기여 0.02%(장착 66판 중 5판 0피해). 반경(근접 자폭 정체성)은 그대로 두고
    //   "서릿조각이 적을 끌어당긴 다음 터지는" 당김(pull)을 붙였다. 원거리에서 싸우는 서리술사도
    //   적이 붙기 전에 한 번 모아서 터뜨릴 수 있고, 붙은 적은 그대로 얼린다.
    // v2.8.5 PHASE D — 단일 33 · 6기 40 DPS(전 무기 최하위). 피해 +25%, 초월 92→118 · 잔류 서리 14→20.
    evoStats: {
      dmg: 118, cd: 1.85, radius: 208, freeze: 0.95, slow: 0.72, slowDur: 2.4, knock: 84, bossStunMul: 0.5,
      fieldLife: 2.4, fieldTick: 0.45, fieldDmg: 20, fieldRadius: 132, fieldFreeze: 0.2,
    },
  },
  // 불씨뱀 — 설치형 자동 사격탑. 새 엔티티 배열 없이 기존 hazards에 shoot 훅으로 구현한다.
  //   hazards 항목이 곧 탑이며, 수명 동안 shootEvery 마다 사거리 안 최근접 적에게 화염탄을 쏜다.
  //   설치 수 상한 = towers(동시 설치 최대). 투사체는 src='emberWyrm'로 발사되어 피해가 100% 이 무기로 집계된다.
  emberWyrm: {
    id: 'emberWyrm',
    owner: 'sorceress',
    name: '불씨뱀',
    kind: '소환',
    icon: 'hydra',
    color: '#ffb066',
    flavor: '불씨뱀을 세워 두면, 그것이 제멋대로 고개를 들어 적을 태운다.',
    passive: 'magnet',
    evo: { id: 'twinFangs', name: '쌍둥이 비늘', color: '#ffdca8', flavor: '두 마리 불씨뱀이 나란히 몸을 세우고, 쉴 새 없이 불을 뱉는다.' },
    levels: [
      { dmg: 26, cd: 5.0, life: 6.2, shootEvery: 0.72, range: 660, speed: 540, shells: 1, towers: 1, pierce: 1 },
      { dmg: 30, cd: 4.8, life: 6.5, shootEvery: 0.68, range: 675, speed: 555, shells: 1, towers: 1, pierce: 1 },
      { dmg: 34, cd: 4.6, life: 6.9, shootEvery: 0.64, range: 690, speed: 570, shells: 1, towers: 2, pierce: 1 },
      { dmg: 39, cd: 4.4, life: 7.3, shootEvery: 0.6, range: 715, speed: 585, shells: 1, towers: 2, pierce: 2 },
      { dmg: 44, cd: 4.2, life: 7.8, shootEvery: 0.56, range: 740, speed: 600, shells: 2, towers: 2, pierce: 2 },
    ],
    // v2.8.5 PHASE D — 피해 비중 2.4%(설치형인데 화력이 낮다). 피해 +30%, 초월 56→66. 연사로 늘어나는 탄환은 최대 3발.
    // PHASE E — 피해량은 그대로 두고 사거리·수명·연사 간격을 올려 "설치해 두면 계속 일하는" 역할을 살렸다.
    evoStats: { dmg: 66, cd: 3.5, life: 10, shootEvery: 0.5, range: 760, speed: 660, shells: 2, towers: 2, pierce: 2 },
  },

  // ===== 🪓 광전사 =====
  whirlwind: {
    id: 'whirlwind',
    owner: 'barbarian',
    name: '회오리 베기',
    kind: '근접',
    icon: 'whirl',
    color: '#ffa04d',
    flavor: '쌍수 검풍이 영웅을 감싸며 사방을 갈아 버린다.',
    passive: 'attackSpeed',
    evo: { id: 'immortalWhirl', name: '폭군의 선풍', color: '#ffd08a', flavor: '폭군의 분노가 회오리가 되어 지옥을 삼킨다.' },
    levels: [
      { dmg: 16, radius: 86, band: 24, spin: 10, blades: 2, hitCd: 0.3 },
      { dmg: 19, radius: 94, band: 26, spin: 10.5, blades: 2, hitCd: 0.28 },
      { dmg: 23, radius: 102, band: 28, spin: 11, blades: 3, hitCd: 0.26 },
      { dmg: 27, radius: 110, band: 30, spin: 11.5, blades: 3, hitCd: 0.24 },
      { dmg: 32, radius: 118, band: 32, spin: 12, blades: 4, hitCd: 0.22 },
    ],
    evoStats: { dmg: 48, radius: 156, band: 40, spin: 14, blades: 5, hitCd: 0.18, shockwave: 1.2, shockDmg: 0.6 },
  },
  doubleThrow: {
    id: 'doubleThrow',
    owner: 'barbarian',
    name: '쌍도끼 투척',
    kind: '투척',
    icon: 'axe',
    color: '#ffc06a',
    flavor: '좌우 쌍도끼를 번갈아 고속으로 내던져 꿰뚫는다.',
    passive: 'projectiles',
    // v2.8.1 — 초월에서 "도끼 왕복 1회 추가 타격"이 붙으면서 이름·문구를 바꿨다(기본 공격·수치는 그대로 유지).
    // 이전 초월명은 '군주의 투척'. returnDmgMul 은 복귀 구간 피해 배율(1 = 동일 피해, 후속 밸런스에서 조정 가능한 단일 값).
    evo: { id: 'twinGale', name: '쌍둥이 회오리', color: '#ffe0a0', flavor: '쌍도끼가 회오리를 그리며 돌아와 등을 베어 낸다.' },
    levels: [
      { dmg: 16, cd: 0.78, count: 2, pierce: 2, speed: 640 },
      { dmg: 18, cd: 0.71, count: 2, pierce: 2, speed: 665 },
      { dmg: 21, cd: 0.64, count: 3, pierce: 2, speed: 690 },
      { dmg: 24, cd: 0.57, count: 3, pierce: 3, speed: 715 },
      { dmg: 28, cd: 0.5, count: 4, pierce: 3, speed: 740 },
    ],
    // v2.8.5 PHASE D — 단일 1,814(Lv.5의 7.3배, 전 무기 1위) · 6기 874. 복귀 피해 배율 1→0.65 · 주기 0.30→0.34.
    evoStats: { dmg: 44, cd: 0.34, count: 6, pierce: 6, speed: 860, returnDmgMul: 0.65 },
  },
  // ---- v2.8.1 신규 4종 (광전사) ----
  // 고대의 망치 — 전방 근접 3연타(무거운 강타). 초월: 전방·좌우 3방향 강타
  hammerOfAncients: {
    id: 'hammerOfAncients',
    owner: 'barbarian',
    name: '고대의 망치',
    kind: '근접',
    icon: 'maul',
    color: '#ffb35c',
    flavor: '선조의 거대한 망치가 전방을 세 번 내리쳐 대지를 울린다.',
    // v2.8.4 PHASE B — 분노 → 질풍. 사거리 150~186의 전방 3연타라 적이 그 밖에 있으면 통째로 빗나간다.
    // 이동속도(+6%/Lv)가 조준 거리 확보(접근·재배치)를 직접 돕는다.
    passive: 'moveSpeed',
    evo: { id: 'verdictOfThree', name: '세 영웅의 심판', color: '#ffd98a', flavor: '세 영웅의 망치가 전방과 좌우를 동시에 내리친다.' },
    levels: [
      { dmg: 67, cd: 1.5, range: 150, arc: 1.4, hits: 3, swing: 0.26, knock: 30, critChance: 0.14 },
      { dmg: 75, cd: 1.4, range: 156, arc: 1.42, hits: 3, swing: 0.26, knock: 31, critChance: 0.14 },
      { dmg: 84, cd: 1.3, range: 162, arc: 1.44, hits: 3, swing: 0.27, knock: 32, critChance: 0.15 },
      { dmg: 93, cd: 1.2, range: 168, arc: 1.46, hits: 3, swing: 0.27, knock: 33, critChance: 0.15 },
      { dmg: 104, cd: 1.1, range: 174, arc: 1.48, hits: 3, swing: 0.28, knock: 34, critChance: 0.16 },
    ],
    // v2.8.5 PHASE D — 피해 비중 2.4%(전방 3연타 · 사거리 186). 기본 피해 +8%, 초월 118→132.
    evoStats: { dmg: 132, cd: 0.85, range: 186, arc: 1.5, hits: 3, angles: [0, -0.9, 0.9], frontHits: 3, swing: 0.26, knock: 40, critChance: 0.18 },
  },
  // 대지 강타 — 전방 직선 4~5단 지면 폭발(바깥으로 순서대로). 초월: 폭발 지점에 잔류 균열
  seismicSlam: {
    id: 'seismicSlam',
    owner: 'barbarian',
    name: '대지 강타',
    kind: '지면',
    icon: 'quake',
    color: '#c9965a',
    flavor: '대지를 내리쳐 전방으로 균열 폭발이 연달아 솟구친다.',
    passive: 'moveSpeed',
    evo: { id: 'sunderedEarth', name: '갈라진 대지', color: '#ffcf8a', flavor: '갈라진 땅이 오래도록 벌어져 그 위의 것을 태운다.' },
    levels: [
      { dmg: 42, cd: 2.4, bursts: 4, radius: 70, delay: 0.5, gap: 0.08, range: 330 },
      { dmg: 46, cd: 2.35, bursts: 4, radius: 74, delay: 0.46, gap: 0.08, range: 350 },
      { dmg: 51, cd: 2.3, bursts: 5, radius: 76, delay: 0.42, gap: 0.08, range: 370 },
      { dmg: 55, cd: 2.25, bursts: 5, radius: 79, delay: 0.38, gap: 0.08, range: 390 },
      { dmg: 60, cd: 2.2, bursts: 5, radius: 82, delay: 0.34, gap: 0.08, range: 410 },
    ],
    // v2.8.5 PHASE D — 가까운 적에게 2~3단만 유효(조준 효율). 폭발 반경 +6, 초월 반경 86→94 · 균열 18→22.
    evoStats: { dmg: 84, cd: 1.6, bursts: 6, radius: 94, delay: 0.3, gap: 0.07, range: 430, crackLife: 1.8, crackDps: 22, crackMax: 6 },
  },
  // 결정타 — 전방 좁은 부채의 단일 대상 집중 타격. 초월: 처형 기준 25% + 처형 시 주변 폭발
  decisiveStrike: {
    id: 'decisiveStrike',
    owner: 'barbarian',
    name: '결정타',
    kind: '근접',
    icon: 'cleave',
    color: '#ff6a4a',
    flavor: '한 점에 모든 힘을 실어, 끝을 맞이할 적을 단번에 베어 넘긴다.',
    passive: 'vitality',
    evo: { id: 'doomstroke', name: '최후의 일격', color: '#ffb070', flavor: '최후의 일격이 끝나고, 쓰러진 자리에서 충격이 터진다.' },
    levels: [
      { dmg: 108, cd: 1.35, range: 130, arc: 0.9, execute: 0.22, knock: 20, resetCd: 0.4, critChance: 0.18 },
      { dmg: 120, cd: 1.28, range: 134, arc: 0.9, execute: 0.22, knock: 21, resetCd: 0.39, critChance: 0.18 },
      { dmg: 134, cd: 1.2, range: 138, arc: 0.92, execute: 0.22, knock: 22, resetCd: 0.38, critChance: 0.19 },
      { dmg: 150, cd: 1.12, range: 142, arc: 0.94, execute: 0.22, knock: 23, resetCd: 0.37, critChance: 0.19 },
      { dmg: 168, cd: 1.05, range: 146, arc: 0.96, execute: 0.22, knock: 24, resetCd: 0.36, critChance: 0.2 },
    ],
    evoStats: { dmg: 232, cd: 0.72, range: 158, arc: 1.0, execute: 0.25, knock: 28, resetCd: 0.28, critChance: 0.22, blast: 0.4, blastRadius: 110 },
  },
  // 발 구르기 — 자기 중심 원형 충격파(낮은 피해·강한 기절·넉백). 초월: 0.22초 간격 3연속
  groundStomp: {
    id: 'groundStomp',
    owner: 'barbarian',
    name: '발 구르기',
    kind: '충격',
    icon: 'stomp',
    color: '#ffab6b',
    flavor: '발을 구르면 땅이 흔들리며 사방의 적이 비틀거린다.',
    passive: 'vitality',
    evo: { id: 'quakeStep', name: '지진의 발', color: '#ffd6a0', flavor: '세 번의 발구름이 땅을 갈라 놓고, 마지막 충격에 악마들이 주저앉는다.' },
    levels: [
      { dmg: 16, cd: 3.2, radius: 150, stun: 0.9, knock: 160, bossStunMul: 0.25 },
      { dmg: 18, cd: 2.95, radius: 162, stun: 0.97, knock: 165, bossStunMul: 0.25 },
      { dmg: 20, cd: 2.7, radius: 174, stun: 1.05, knock: 170, bossStunMul: 0.25 },
      { dmg: 22, cd: 2.45, radius: 187, stun: 1.12, knock: 175, bossStunMul: 0.25 },
      { dmg: 24, cd: 2.2, radius: 200, stun: 1.2, knock: 180, bossStunMul: 0.25 },
    ],
    // v2.8.5 PHASE D — 생존·CC형(접근 저지 265px/8초, 기준 186px)이지만 피해가 7~20 DPS로 너무 낮았다.
    // 기절·넉백은 그대로 두고 피해만 +33%(12~18→16~24, 초월 30→38).
    evoStats: { dmg: 38, cd: 1.9, radius: 215, stun: 1.35, knock: 210, bossStunMul: 0.25, chain: 3, chainGap: 0.22, lastStun: 1.6, lastDmgMul: 1.3, lastRadiusMul: 1.12 },
  },
  // ---- v2.8.1 비활성(데이터·초월·공격 로직 전부 보존) ----
  // 광폭 연격의 '근접 단일' 역할은 결정타가, 전장의 외침의 '원형 CC' 역할은 발 구르기가 이어받는다.
  frenzy: {
    id: 'frenzy',
    owner: 'barbarian',
    enabled: false,
    name: '광폭 연격',
    kind: '근접',
    icon: 'slash',
    color: '#ff8a5c',
    flavor: '가까운 적에게 파고들어 대검을 미친 듯이 내리친다.',
    passive: 'attackPower',
    evo: { id: 'berserkerRage', name: '광전사의 분노', color: '#ff9f7a', flavor: '광전사의 분노가 두 갈래 검광이 되어 갈라놓는다.' },
    levels: [
      { dmg: 38, cd: 0.8, range: 126, arc: 1.5, knock: 26, hits: 1 },
      { dmg: 45, cd: 0.72, range: 134, arc: 1.6, knock: 28, hits: 1 },
      { dmg: 53, cd: 0.64, range: 142, arc: 1.7, knock: 30, hits: 1 },
      { dmg: 62, cd: 0.57, range: 150, arc: 1.8, knock: 32, hits: 1 },
      { dmg: 72, cd: 0.5, range: 160, arc: 1.9, knock: 34, hits: 2 },
    ],
    evoStats: { dmg: 112, cd: 0.3, range: 196, arc: 2.3, knock: 44, hits: 2 },
  },
  warCry: {
    id: 'warCry',
    owner: 'barbarian',
    enabled: false,
    name: '전장의 외침',
    kind: '함성',
    icon: 'shout',
    color: '#ffb86b',
    flavor: '주기적으로 함성 충격파를 내질러 적을 밀쳐낸다.',
    passive: 'vitality',
    evo: { id: 'battleCry', name: '전투의 함성', color: '#ffd398', flavor: '전장이 뒤흔들리고, 악마들이 넋을 잃는다.' },
    levels: [
      { dmg: 34, cd: 2.4, radius: 160, stun: 0.55, knock: 120 },
      { dmg: 41, cd: 2.22, radius: 172, stun: 0.6, knock: 130 },
      { dmg: 49, cd: 2.04, radius: 184, stun: 0.65, knock: 140 },
      { dmg: 58, cd: 1.87, radius: 196, stun: 0.71, knock: 150 },
      { dmg: 68, cd: 1.7, radius: 210, stun: 0.78, knock: 160 },
    ],
    evoStats: { dmg: 104, cd: 1.3, radius: 285, stun: 1.0, knock: 210 },
  },

  // ===== 🛡️ 성기사 =====
  blessedHammer: {
    id: 'blessedHammer',
    owner: 'paladin',
    name: '성스러운 망치',
    kind: '신성',
    icon: 'hammer',
    color: '#ffd98a',
    flavor: '성스러운 망치가 나선을 그리며 주위를 분쇄한다.',
    passive: 'attackPower',
    evo: { id: 'heavenJudgment', name: '천상의 심판', color: '#fff2b8', flavor: '심판의 망치가 천지를 내리친다.' },
    levels: [
      { dmg: 26, count: 2, radius: 100, spin: 3.0, size: 26, hitCd: 0.36, throwCd: 1.4, throwDmg: 1.0 },
      { dmg: 31, count: 2, radius: 110, spin: 3.3, size: 28, hitCd: 0.34, throwCd: 1.28, throwDmg: 1.05 },
      { dmg: 38, count: 3, radius: 120, spin: 3.6, size: 30, hitCd: 0.31, throwCd: 1.15, throwDmg: 1.1 },
      { dmg: 46, count: 3, radius: 130, spin: 3.9, size: 32, hitCd: 0.28, throwCd: 1.0, throwDmg: 1.15 },
      { dmg: 55, count: 4, radius: 142, spin: 4.1, size: 34, hitCd: 0.26, throwCd: 0.85, throwDmg: 1.2 },
    ],
    evoStats: { dmg: 84, count: 6, radius: 160, spin: 4.6, size: 44, hitCd: 0.22, throwCd: 0.65, throwDmg: 1.3, nova: 2.4 },
  },
  fistOfHeavens: {
    id: 'fistOfHeavens',
    owner: 'paladin',
    name: '성광 기둥',
    kind: '신성',
    icon: 'pillar',
    color: '#fff0a8',
    flavor: '천상의 번개 기둥이 적 머리 위로 내리꽂히고 성탄이 퍼진다.',
    passive: 'attackSpeed',
    evo: { id: 'wrathOfHeaven', name: '천벌', color: '#fff8d0', flavor: '하늘이 열리고 심판의 빛이 쏟아진다.' },
    levels: [
      { dmg: 40, cd: 2.4, count: 2, radius: 64, delay: 0.5, cross: 4, crossDmg: 0.5 },
      { dmg: 47, cd: 2.2, count: 2, radius: 68, delay: 0.48, cross: 4, crossDmg: 0.52 },
      { dmg: 55, cd: 2.02, count: 3, radius: 72, delay: 0.46, cross: 5, crossDmg: 0.54 },
      { dmg: 65, cd: 1.86, count: 3, radius: 76, delay: 0.44, cross: 6, crossDmg: 0.56 },
      { dmg: 76, cd: 1.7, count: 4, radius: 80, delay: 0.42, cross: 6, crossDmg: 0.6 },
    ],
    evoStats: { dmg: 118, cd: 1.02, count: 6, radius: 96, delay: 0.4, cross: 8, crossDmg: 0.65 },
  },
  holyBolt: {
    id: 'holyBolt',
    owner: 'paladin',
    name: '성광 창',
    kind: '신성',
    icon: 'holyBolt',
    color: '#ffeeb0',
    flavor: '성스러운 빛줄기가 일직선의 악마를 꿰뚫는다.',
    passive: 'attackPower',
    evo: { id: 'lightOfSalvation', name: '구원의 빛', color: '#fffbe0', flavor: '구원의 빛이 어둠을 가르고 모든 것을 정화한다.' },
    levels: [
      { dmg: 26, cd: 1.0, count: 1, pierce: 6, speed: 900 },
      { dmg: 30, cd: 0.93, count: 1, pierce: 7, speed: 930 },
      { dmg: 35, cd: 0.86, count: 2, pierce: 8, speed: 960 },
      { dmg: 40, cd: 0.79, count: 2, pierce: 9, speed: 990 },
      { dmg: 46, cd: 0.72, count: 3, pierce: 10, speed: 1020 },
    ],
    evoStats: { dmg: 74, cd: 0.36, count: 3, pierce: 99, speed: 1120 },
  },
  holyShock: {
    id: 'holyShock',
    owner: 'paladin',
    name: '성광 파동',
    kind: '신성',
    icon: 'aura',
    color: '#ffe08a',
    flavor: '주기적으로 성스러운 번개 오라가 주변을 감전시킨다.',
    passive: 'attackSpeed',
    evo: { id: 'auraOfJustice', name: '정의의 오라', color: '#fff4c0', flavor: '정의의 오라가 대지를 태우며 심판한다.' },
    levels: [
      { dmg: 20, cd: 1.1, radius: 132, stun: 0.14 },
      { dmg: 24, cd: 1.0, radius: 142, stun: 0.16 },
      { dmg: 28, cd: 0.92, radius: 152, stun: 0.18 },
      { dmg: 32, cd: 0.85, radius: 164, stun: 0.21 },
      { dmg: 36, cd: 0.78, radius: 176, stun: 0.24 },
    ],
    evoStats: { dmg: 56, cd: 0.48, radius: 230, stun: 0.38, arcs: 5 },
  },

  // ===== 💀 강령술사 =====
  boneSpear: {
    id: 'boneSpear',
    owner: 'necromancer',
    name: '뼈 창',
    kind: '뼈',
    icon: 'spear',
    color: '#e6e1d0',
    flavor: '뼈로 된 창이 일직선의 적들을 꿰뚫는다.',
    passive: 'projectiles',
    evo: { id: 'boneStorm', name: '뼈의 폭풍', color: '#f2eddc', flavor: '뼈의 창날이 폭풍처럼 쏟아진다.' },
    levels: [
      { dmg: 32, cd: 1.24, count: 2, pierce: 3, speed: 640 },
      { dmg: 37, cd: 1.12, count: 2, pierce: 4, speed: 660 },
      { dmg: 43, cd: 1.0, count: 3, pierce: 4, speed: 680 },
      { dmg: 50, cd: 0.9, count: 3, pierce: 5, speed: 700 },
      { dmg: 58, cd: 0.78, count: 4, pierce: 6, speed: 730 },
    ],
    evoStats: { dmg: 98, cd: 0.5, count: 5, pierce: 99, speed: 840 },
  },
  poisonNova: {
    id: 'poisonNova',
    owner: 'necromancer',
    name: '맹독 고리',
    kind: '독',
    icon: 'poison',
    color: '#8de08a',
    flavor: '맹독 고리가 영웅을 중심으로 퍼져 나가 중독시킨다.',
    passive: 'attackPower',
    evo: { id: 'seaOfVenom', name: '맹독의 바다', color: '#a8f0a0', flavor: '대지가 맹독으로 물들고, 숨 쉬는 것 모두 쓰러진다.' },
    levels: [
      { dmg: 22, cd: 2.1, count: 10, speed: 300, pierce: 2, dot: 0.6, dotDur: 2.0 },
      { dmg: 25, cd: 1.95, count: 12, speed: 310, pierce: 2, dot: 0.67, dotDur: 2.15 },
      { dmg: 28, cd: 1.8, count: 14, speed: 320, pierce: 3, dot: 0.74, dotDur: 2.3 },
      { dmg: 32, cd: 1.65, count: 16, speed: 330, pierce: 3, dot: 0.82, dotDur: 2.45 },
      { dmg: 35, cd: 1.5, count: 19, speed: 340, pierce: 3, dot: 0.95, dotDur: 2.6 },
    ],
    evoStats: { dmg: 52, cd: 0.9, count: 28, speed: 390, pierce: 4, dot: 1.45, dotDur: 3.2, pool: true },
  },
  corpseExplosion: {
    id: 'corpseExplosion',
    owner: 'necromancer',
    name: '시체 폭발',
    kind: '뼈',
    icon: 'skull',
    color: '#ff6b6b',
    flavor: '쓰러진 적의 시체가 터져 주변을 핏빛으로 날려 버린다.',
    passive: 'attackSpeed',
    evo: { id: 'deathChain', name: '죽음의 연쇄', color: '#ff9a9a', flavor: '죽음이 죽음을 부르고, 시체가 연쇄로 폭발한다.' },
    levels: [
      { dmg: 46, cd: 2.4, radius: 92, chain: 0, corpses: 1 },
      { dmg: 54, cd: 2.2, radius: 98, chain: 0, corpses: 1 },
      { dmg: 64, cd: 2.0, radius: 104, chain: 1, corpses: 1 },
      { dmg: 76, cd: 1.85, radius: 110, chain: 2, corpses: 2 },
      { dmg: 90, cd: 1.7, radius: 118, chain: 2, corpses: 2 },
    ],
    evoStats: { dmg: 140, cd: 0.9, radius: 150, chain: 4, corpses: 3 },
  },
  teeth: {
    id: 'teeth',
    owner: 'necromancer',
    name: '뼈 이빨',
    kind: '뼈',
    icon: 'teeth',
    color: '#efe8d2',
    flavor: '전방 부채꼴로 수많은 뼈 이빨을 뿌려 댄다.',
    passive: 'projectiles',
    evo: { id: 'abyssFang', name: '심연의 송곳니', color: '#fff8e8', flavor: '심연의 송곳니가 사방을 물어뜯는다.' },
    levels: [
      { dmg: 14, cd: 1.1, count: 5, spread: 0.52, pierce: 1, speed: 580 },
      { dmg: 16, cd: 1.0, count: 6, spread: 0.56, pierce: 1, speed: 600 },
      { dmg: 19, cd: 0.9, count: 7, spread: 0.6, pierce: 2, speed: 620 },
      { dmg: 21, cd: 0.8, count: 8, spread: 0.63, pierce: 2, speed: 640 },
      { dmg: 24, cd: 0.7, count: 9, spread: 0.66, pierce: 2, speed: 660 },
    ],
    evoStats: { dmg: 38, cd: 0.36, count: 15, spread: 0.95, pierce: 3, speed: 780 },
  },
};

export const WEAPON_IDS = Object.keys(WEAPONS);
/** 직업의 전체 무기(데이터 보존 확인용 — 비활성 직업 포함 20종) */
export const allWeaponsFor = (heroId) => WEAPON_IDS.filter((id) => WEAPONS[id].owner === heroId);
/**
 * 무기가 출시 콘텐츠에 포함되는지 — 두 조건을 함께 판정한다(v2.8 통합).
 *  1) 소유 직업이 활성인가 (isHeroEnabled)
 *  2) 무기 자체가 활성인가 — 항목에 선택적으로 `enabled: false`를 주면 차단된다(플래그가 없으면 활성)
 * 카드·보물상자·도감·직업 상세·시작 무기 검증이 모두 이 함수 하나를 경유한다.
 */
export const isWeaponEnabled = (id) => {
  const w = WEAPONS[id];
  if (!w) return false;
  if (!isHeroEnabled(w.owner)) return false;
  // v2.8.1 — 비활성 무기(enabled:false)는 검증 모드(all)에서도 차단한다.
  // contentMode 'all'은 "직업 5종까지 데이터를 본다"는 뜻이고, 무기 단위 차단 플래그는 모드와 무관하게 적용된다.
  return w.enabled !== false;
};
/** 활성 직업의 무기 풀(신규 플레이에 등장하는 무기). 풀 구조는 v2.6과 같다. */
export const weaponsFor = (heroId) => (isHeroEnabled(heroId) ? allWeaponsFor(heroId).filter((id) => isWeaponEnabled(id)) : []);
export const ACTIVE_WEAPON_IDS = WEAPON_IDS.filter((id) => isWeaponEnabled(id));

// ---------- 패시브 ----------
export const PASSIVES = {
  attackPower: {
    id: 'attackPower',
    name: '분노',
    icon: 'fist',
    color: '#ff7a5c',
    max: 5,
    desc: (lv) => `모든 피해량 +${Math.round(10 * lv)}%`,
  },
  attackSpeed: {
    id: 'attackSpeed',
    name: '신속',
    icon: 'hourglass',
    color: '#ffd166',
    max: 5,
    desc: (lv) => `스킬 재사용 대기 -${Math.round((1 - Math.pow(0.92, lv)) * 100)}%`,
  },
  moveSpeed: {
    id: 'moveSpeed',
    name: '질풍',
    icon: 'boot',
    color: '#8ee0c0',
    max: 5,
    desc: (lv) => `이동속도 +${Math.round(6 * lv)}%`,
  },
  magnet: {
    id: 'magnet',
    name: '영혼 자석',
    icon: 'magnet',
    color: '#7fc8ff',
    max: 5,
    desc: (lv) => `보석 흡수 범위 +${Math.round(18 * lv)}%`,
  },
  vitality: {
    id: 'vitality',
    name: '불굴',
    icon: 'heart',
    color: '#ff6b8a',
    max: 5,
    desc: (lv) => `최대체력 +${22 * lv} · 초당 재생 +${(0.5 * lv).toFixed(1)}`,
  },
  projectiles: {
    id: 'projectiles',
    name: '연사',
    icon: 'plus',
    color: '#c9b6ff',
    max: 5,
    desc: (lv) => `모든 스킬 투사체/타격 +${lv}`,
  },
};
export const PASSIVE_IDS = Object.keys(PASSIVES);

// ---------- 패시브 연결 (v2.8.4 PHASE B — 3/3/3/3/3/3) ----------
// 활성 18종이 패시브 6종과 정확히 3종씩 연결된다. 초월 조건은 그대로 '무기 Lv.5 + 짝 패시브 Lv.1'.
// 배치는 "그 패시브가 그 무기의 실제 손실을 줄여 주는가"를 기준으로 묶었다.
//   분노(attackPower)  한 방이 큰 무기        → piercer · frozenOrb · meteor
//   신속(attackSpeed)  쿨다운으로 dps가 정해짐 → whirlwind · blizzard · chainLightning
//   연사(projectiles)  개수 필드가 있는 무기    → multiShot · shardburst · doubleThrow
//   불굴(vitality)     붙어서 싸우는 근접       → decisiveStrike · groundStomp · frostburst
//   질풍(moveSpeed)    사거리 안으로 들어가야 함 → returningChakram · seismicSlam · hammerOfAncients
//   영혼 자석(magnet)  화면 밖에서 처치(보석이 멀리) → arrowstorm · emberWyrm · lightningFury
// 같은 패시브 3종을 모으면 패시브 Lv.1 한 번으로 세 무기의 초월이 모두 열린다(빌드 축).
export const passivePairs = (id) => ACTIVE_WEAPON_IDS.filter((w) => WEAPONS[w].passive === id);

// ---------- 슬롯 상한 (v2.8 기반 정리) ----------
// 무기 3칸 · 패시브 6칸 = HUD 최대 9칸. 값은 상수 하나로만 관리한다.
export const MAX_WEAPONS = 3;
export const MAX_PASSIVES = PASSIVE_IDS.length; // 6 (패시브 종류 수 = 슬롯 상한)

// ---------- 몬스터 ----------
// PHASE D — 몹 특성(trait). 새 몬스터를 만들지 않고 기존 10종에 '움직임·공격 방식'만 부여한다.
//   pack    무리로 몰려온다(스테이지 스폰에서 팩 단위로 등장)
//   charger 전조 후 돌진(정지 → 직선 고속 이동 → 재정비)
//   shooter 거리를 유지하며 원거리 탄을 쏜다(기존 적 탄환 시스템 재사용)
//   brute   느리고 단단하며 넉백을 덜 받는다
// 수치는 모두 '그 몹의 기본값에 대한 배율/초'이며 난이도·시간 배율은 기존 경로에서 그대로 곱해진다.
export const MOBS = {
  fallen: { id: 'fallen', name: '잿불 임프', img: 'assets/mob/fallen-walk.webp', hp: 15, speed: 66, dmg: 6, xp: 1, size: 44, gold: 1, trait: 'pack', packMin: 2, packMax: 4 },
  goatman: { id: 'goatman', name: '뿔염소 사냥꾼', img: 'assets/mob/goatman-walk.webp', hp: 23, speed: 74, dmg: 7, xp: 1, size: 48, gold: 1, trait: 'charger', charge: { cd: 4.6, range: 320, wind: 0.34, dur: 0.3, mul: 3.0 } },
  skeleton: { id: 'skeleton', name: '해골', img: 'assets/mob/skeleton-walk.webp', hp: 19, speed: 58, dmg: 6, xp: 1, size: 46, gold: 1, trait: 'shooter', shot: { cd: 3.8, range: 340, keep: 205, speed: 280, mul: 0.3, count: 1, spread: 0, color: '#e6dfc6', boltR: 7 } },
  zombie: { id: 'zombie', name: '좀비', img: 'assets/mob/zombie-walk.webp', hp: 40, speed: 44, dmg: 9, xp: 2, size: 52, gold: 2, trait: 'brute', knockResist: 0.5 },
  flayer: { id: 'flayer', name: '가죽벗김 도살자', img: 'assets/mob/flayer-walk.webp', hp: 26, speed: 88, dmg: 8, xp: 1, size: 44, gold: 1, trait: 'charger', charge: { cd: 2.8, range: 250, wind: 0.22, dur: 0.22, mul: 3.4 } },
  venomlord: { id: 'venomlord', name: '독날개 군주', img: 'assets/mob/venomlord-walk.webp', hp: 52, speed: 50, dmg: 11, xp: 2, size: 56, gold: 2, trait: 'shooter', shot: { cd: 4.4, range: 380, keep: 235, speed: 230, mul: 0.22, count: 2, spread: 0.22, color: '#8de08a', boltR: 8, slow: 0.3, slowDur: 1.2 } },
  deathlord: { id: 'deathlord', name: '뼈갑 군주', img: 'assets/mob/deathlord-walk.webp', hp: 72, speed: 56, dmg: 13, xp: 3, size: 60, gold: 3, trait: 'shooter', shot: { cd: 4.8, range: 430, keep: 270, speed: 230, mul: 0.2, count: 2, spread: 0.34, color: '#b98cff', boltR: 9, slow: 0.22, slowDur: 1.0 } },
  scarab: { id: 'scarab', name: '모래딱정', img: 'assets/mob/scarab-walk.webp', hp: 22, speed: 96, dmg: 6, xp: 1, size: 38, gold: 1, trait: 'pack', packMin: 3, packMax: 5 },
  cow: { id: 'cow', name: '들소', img: 'assets/mob/cow-walk.webp', hp: 44, speed: 62, dmg: 9, xp: 2, size: 52, gold: 2, trait: 'brute', knockResist: 0.35 },
  cowChampion: { id: 'cowChampion', name: '들소 투사', img: 'assets/mob/cowChampion-walk.webp', hp: 108, speed: 54, dmg: 15, xp: 4, size: 66, gold: 4, trait: 'charger', charge: { cd: 5.2, range: 380, wind: 0.46, dur: 0.34, mul: 2.7 } },
};

/** 몹 정의에서 특성 설정을 안전하게 꺼낸다(특성이 없으면 null) */
export const mobTrait = (def) => (def && def.trait ? def.trait : null);

// ---------- 보스 ----------
// hp · speed · dmg · size · xp · gold 는 v2.4 밸런스 그대로 유지한다.
// pattern: 보스별 전투 패턴(전조 → 발동 → 빈틈). 새 보스를 늘리지 않고 6종의 개성을 살린다.
//   kind: charge(돌진) · zone(장판) · barrage(방사 탄막) · volley(조준 탄막) · nova(확산 파동) · slam(착지 강타) · summon(부하 소환)
//   warn = 공격 전조(초) · active = 발동 · recover = 공격 후 빈틈(초, 이 동안 받는 피해 1.25배)
//   gap = 다음 공격까지 추격 시간
export const BOSSES = {
  andariel: {
    id: 'andariel', name: '라스', title: '고통의 시녀', img: 'assets/boss/andariel.webp',
    hp: 2200, speed: 62, dmg: 20, size: 148, xp: 40, gold: 60,
    style: '역병의 장판',
    pattern: {
      gap: 2.7,
      attacks: [
        { kind: 'zone', name: '역병 장판', warn: 1.05, active: 0.25, recover: 1.0, count: 3, radius: 78, spread: 210, dmgMul: 0.7, hazardDps: 4, hazardLife: 2.6, kindHazard: 'poison', color: '#7dff8a' },
        { kind: 'summon', name: '부하 소환', warn: 0.9, active: 0.2, recover: 1.15, count: 4, radius: 100, color: '#b06bff' },
      ],
    },
  },
  duriel: {
    id: 'duriel', name: '벨로그', title: '빙결의 군주', img: 'assets/boss/duriel.webp',
    hp: 2800, speed: 56, dmg: 24, size: 156, xp: 50, gold: 80,
    style: '고통의 돌진',
    pattern: {
      gap: 2.4,
      attacks: [
        { kind: 'charge', name: '돌진', warn: 0.92, active: 0.55, recover: 1.25, len: 620, width: 88, speed: 700, dmgMul: 1.15, color: '#ff8a5c' },
        { kind: 'nova', name: '냉기 파동', warn: 0.78, active: 0.1, recover: 1.0, maxR: 340, speed: 640, band: 54, dmgMul: 0.6, slow: 0.5, slowDur: 1.4, color: '#8fd8ff' },
      ],
    },
  },
  diablo: {
    id: 'diablo', name: '카르가스', title: '재앙의 심장', img: 'assets/boss/diablo.webp',
    hp: 4200, speed: 58, dmg: 28, size: 172, xp: 90, gold: 150,
    style: '공포의 탄막',
    pattern: {
      gap: 2.6,
      attacks: [
        { kind: 'barrage', name: '화염 탄막', warn: 0.9, active: 0.12, recover: 1.05, count: 18, bulletSpeed: 250, bulletR: 11, dmgMul: 0.5, color: '#ff7a3a' },
        { kind: 'nova', name: '지옥 불길', warn: 0.8, active: 0.1, recover: 0.95, maxR: 320, speed: 560, band: 56, dmgMul: 0.6, color: '#ff8a45' },
      ],
    },
  },
  cowKing: {
    id: 'cowKing', name: '모르그', title: '뿔왕', img: 'assets/boss/cowKing.webp',
    hp: 3800, speed: 60, dmg: 26, size: 164, xp: 80, gold: 130,
    style: '대지 강타',
    pattern: {
      gap: 2.8,
      attacks: [
        { kind: 'slam', name: '도약 강타', warn: 1.15, active: 0.1, recover: 1.2, radius: 168, dmgMul: 1.0, color: '#ffb15c' },
        { kind: 'summon', name: '들소 소환', warn: 0.95, active: 0.2, recover: 1.0, count: 4, radius: 105, mob: 'cow', color: '#c8a04a' },
      ],
    },
  },
  mephisto: {
    id: 'mephisto', name: '사베른', title: '증오의 군주', img: 'assets/boss/mephisto.webp',
    hp: 2600, speed: 60, dmg: 22, size: 152, xp: 55, gold: 90,
    style: '증오의 저격',
    pattern: {
      gap: 2.4,
      attacks: [
        { kind: 'volley', name: '증오의 일격', warn: 0.85, active: 0.12, recover: 0.95, count: 5, spread: 0.62, bulletSpeed: 330, bulletR: 9, dmgMul: 0.55, color: '#a8b6ff' },
        { kind: 'zone', name: '번개 표적', warn: 0.95, active: 0.2, recover: 0.85, count: 2, radius: 68, spread: 150, dmgMul: 0.85, hazardDps: 3, hazardLife: 1.8, kindHazard: 'ice', color: '#c9b6ff' },
      ],
    },
  },
  baal: {
    id: 'baal', name: '드라코스', title: '파괴의 군주', img: 'assets/boss/baal.webp',
    hp: 3000, speed: 54, dmg: 25, size: 160, xp: 60, gold: 100,
    style: '파괴의 군세',
    pattern: {
      gap: 3.0,
      attacks: [
        { kind: 'summon', name: '군세 소환', warn: 1.0, active: 0.2, recover: 1.15, count: 5, radius: 115, mob: 'deathlord', color: '#8f6bff' },
        { kind: 'slam', name: '파괴의 일격', warn: 1.2, active: 0.1, recover: 1.3, radius: 196, dmgMul: 1.05, color: '#ff8a6a' },
      ],
    },
  },
};

// ---------- 스테이지 ----------
// PHASE D — 스테이지 3종의 '플레이 감각'을 데이터로 구분한다(새 스테이지·새 몹 없음).
//   weights  일반 몹 등장 비율(합 100). 이전에는 이 목록이 실제 스폰에 쓰이지 않아 3스테이지 모두 잿불 임프만 나왔다.
//   spawn    { interval: 기본 간격 배율(클수록 느림), batchEvery: 초당 한 마리씩 늘어나는 묶음 주기,
//              packChance/packMul: 무리(팩) 스폰 확률, pressure: [초, 배율] 키프레임 — 1보다 작으면 더 자주 나온다 }
//   events   스테이지별 압박 순간(긴장 곡선). at(초)에 몹을 한꺼번에 내보낸다 — 새 몹이 아니라 그 스테이지 몹만 쓴다.
//   bossHpMul/bossGapMul  보스 체력·공격 간격 배율(스테이지 특색: 지옥은 빠른 공세, 들소는 묵직한 체력)
//   mood     전투 분위기 문구(HUD·선택 화면 설명용, 판정에는 영향 없음)
export const STAGES = [
  {
    id: 'forest',
    name: '어둠의 숲',
    sub: 'THE DARK WOOD',
    desc: '뒤틀린 고목과 안개가 깔린 숲. 잿불 임프 무리가 떼로 몰려오고, 해골 궁수가 뒤에서 쏜다.',
    duration: 180,
    floor: 'forest',
    art: 'assets/boss/andariel.webp',
    tint: '#1b2a1c',
    fog: 'rgba(22,38,24,0.55)',
    mobs: ['fallen', 'goatman', 'skeleton', 'zombie'],
    weights: { fallen: 44, goatman: 24, skeleton: 20, zombie: 12 },
    elite: 'goatman',
    spawn: {
      interval: 1.2,
      batchEvery: 46,
      packChance: 0.3,
      pressure: [[0, 1.18], [45, 1.06], [90, 0.98], [135, 0.9], [180, 0.82]],
    },
    events: [
      { at: 48, kind: 'surge', mob: 'fallen', count: 12, toast: '숲의 습격', sub: '잿불 임프 무리가 사방에서 몰려온다' },
      { at: 96, kind: 'line', mob: 'skeleton', count: 8, toast: '뼈의 사격선', sub: '해골 궁수가 일제히 시위를 당긴다' },
      { at: 148, kind: 'surge', mob: 'goatman', count: 7, toast: '뿔염소 사냥꾼의 돌격', sub: '뿔 달린 무리가 달려든다' },
    ],
    bossHpMul: 1.0,
    bossGapMul: 1.0,
    // 스테이지 몹 풀의 기본 체력·공격력 보정(평균 체력: 숲 20.7 / 지옥 33.7 / 들소 41.0)
    //  · 몹 구성만 바꾸면 스테이지 난이도가 2배씩 뛰므로, 풀의 평균을 기준선에 맞춘다.
    //  · 들소는 의도적으로 조금 더 두껍게(×0.68 ≈ 27.9) 남겨 "묵직함"을 유지한다.
    mobHpMul: 1.0,
    mobDmgMul: 1.0,
    mood: '안개와 고목 · 느린 시작과 후반의 무리 파도',
    bosses: ['andariel', 'duriel', 'diablo'],
    bossAt: [60, 120, 180],
    final: 'diablo',
  },
  {
    id: 'hell',
    name: '지옥 성채',
    sub: 'THE HELLFORGE',
    desc: '용암이 흐르는 성채. 가죽벗김 도살자가 파고들고 독날개 군주·뼈갑 군주가 탄을 뿌린다 — 사방에서 날아오는 것을 피해야 한다.',
    duration: 180,
    floor: 'hell',
    art: 'assets/boss/mephisto.webp',
    tint: '#2b1712',
    fog: 'rgba(46,16,10,0.55)',
    mobs: ['flayer', 'venomlord', 'deathlord', 'skeleton'],
    weights: { flayer: 58, venomlord: 15, deathlord: 8, skeleton: 19 },
    elite: 'deathlord',
    spawn: {
      interval: 1.06,
      batchEvery: 34,
      packChance: 0.14,
      pressure: [[0, 1.0], [45, 0.94], [90, 0.9], [135, 0.87], [180, 0.85]],
    },
    events: [
      { at: 40, kind: 'surge', mob: 'flayer', count: 10, toast: '가죽벗김 도살자의 습격', sub: '칼날이 사방에서 튀어나온다' },
      { at: 88, kind: 'ring', mob: 'venomlord', count: 5, toast: '독날개 군주의 포위', sub: '초록 탄이 사방을 봉쇄한다' },
      { at: 132, kind: 'line', mob: 'deathlord', count: 5, toast: '뼈갑 군주의 행렬', sub: '죽음이 일렬로 다가온다' },
    ],
    bossHpMul: 1.05,
    bossGapMul: 0.92,
    mobHpMul: 0.74,
    mobDmgMul: 0.92,
    mood: '용암과 열기 · 원거리 탄막과 빠른 보스 공세',
    bosses: ['mephisto', 'baal', 'diablo'],
    bossAt: [60, 120, 180],
    final: 'diablo',
  },
  {
    id: 'cow',
    name: '잿빛 목초지',
    sub: 'ASHEN PASTURE',
    desc: '초록 목초지에 피가 뿌려진 들소의 땅. 묵직한 들소 떼와 모래딱정 소용돌이가 앞을 막는다.',
    duration: 180,
    floor: 'cow',
    art: 'assets/boss/cowKing.webp',
    tint: '#26301a',
    fog: 'rgba(30,44,20,0.5)',
    mobs: ['cow', 'cowChampion', 'goatman', 'scarab'],
    weights: { cow: 44, cowChampion: 8, goatman: 20, scarab: 28 },
    elite: 'cowChampion',
    spawn: {
      interval: 1.14,
      batchEvery: 40,
      packChance: 0.26,
      pressure: [[0, 1.08], [40, 1.0], [85, 0.93], [130, 0.89], [180, 0.84]],
    },
    events: [
      { at: 36, kind: 'surge', mob: 'cow', count: 9, toast: '들소 떼의 질주', sub: '목초지가 발굽 소리로 가득하다' },
      { at: 84, kind: 'ring', mob: 'scarab', count: 10, toast: '모래딱정 소용돌이', sub: '딱정벌레가 소용돌이를 그린다' },
      { at: 136, kind: 'surge', mob: 'cowChampion', count: 4, toast: '들소 투사의 돌격', sub: '거구가 몸을 낮추고 달려든다' },
    ],
    bossHpMul: 1.12,
    bossGapMul: 1.04,
    mobHpMul: 0.68,
    mobDmgMul: 0.95,
    mood: '피 묻은 목초지 · 묵직한 무리와 돌진',
    bosses: ['duriel', 'andariel', 'cowKing'],
    bossAt: [60, 120, 180],
    final: 'cowKing',
  },
];

/** 스테이지의 시간별 스폰 압박 배율(키프레임 사이 선형 보간) */
export function stagePressure(stage, t) {
  const k = stage && stage.spawn && stage.spawn.pressure;
  if (!k || !k.length) return 1;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const [t0, v0] = k[i - 1];
      const [t1, v1] = k[i];
      const u = t1 === t0 ? 0 : (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * u;
    }
  }
  return k[k.length - 1][1];
}

/** 가중치로 일반 몹을 고른다(스테이지 몹 풀 안에서만) */
export function pickStageMob(stage, rng = Math.random) {
  const mobs = (stage && stage.mobs) || [];
  if (!mobs.length) return 'fallen';
  const w = (stage && stage.weights) || {};
  let total = 0;
  for (const id of mobs) total += w[id] > 0 ? w[id] : 0;
  if (total <= 0) return mobs[Math.floor(rng() * mobs.length)] || 'fallen';
  let r = rng() * total;
  for (const id of mobs) {
    const v = w[id] > 0 ? w[id] : 0;
    if (v <= 0) continue;
    r -= v;
    if (r <= 0) return id;
  }
  return mobs[mobs.length - 1];
}

// ---------- 난이도 ----------
// 배율은 모두 "쉬움 = 현재 밸런스 1.0" 기준. 스폰 밀도는 스폰 간격을 spawnMul 로 나눈다.
// PHASE D — 세 난이도의 '성격'을 배율 외의 축으로도 구분한다.
//   쉬움: 적 hp·공격력은 기준값 그대로(가장 부드러움). 경험치 xpMul 1.25 · 보스 체력 0.8 · 보스 공세 느림 — 성장과 초월을 경험하는 난이도
//   보통: 체력·공격력·밀도가 함께 오르는 기준선. 무기 조합과 이동 전략이 의미를 갖는 난이도
//   어려움: 밀도·이속·보스 체력이 모두 높고 경험치가 적다(xpMul 0.9) — 직업 장점과 빌드 완성도가 필요한 난이도
//   rampSec: 난이도 배율이 최대가 되기까지 걸리는 시간(쉬움은 완만하게, 어려움은 빠르게 조여 온다)
//   eliteEvery: 정예 무리 등장 주기(초) — 쉬움은 드물게, 어려움은 자주
//   bossHpMul/bossGapMul: 보스 체력 / 보스 공격 후 다음 공격까지의 간격 배율
export const DIFFICULTIES = [
  {
    id: 'easy',
    name: '쉬움',
    sub: '성장의 문턱',
    desc: '적은 기준값 그대로, 경험치는 1.25배. 보스도 약해 초월(무기 Lv.5 + 패시브)까지 무난히 도달한다.',
    color: '#7ad48c',
    hpMul: 1.0,
    dmgMul: 1.0,
    spawnMul: 1.0,
    speedMul: 1.0,
    goldMul: 1.0,
    xpMul: 1.25,
    bossHpMul: 1.0,
    bossGapMul: 1.05,
    eliteEvery: 22,
    rampSec: 50,
  },
  {
    id: 'normal',
    name: '보통',
    sub: '핏빛 행군',
    desc: '적이 더 단단하고 자주 몰려온다. 무기 조합과 이동으로 버티는 기본 난이도 — 금화도 그만큼 더 준다.',
    color: '#e8b45a',
    hpMul: 1.95,
    dmgMul: 1.65,
    spawnMul: 1.42,
    speedMul: 1.07,
    goldMul: 1.2,
    xpMul: 1.0,
    bossHpMul: 1.25,
    bossGapMul: 0.92,
    eliteEvery: 21,
    rampSec: 32,
  },
  {
    id: 'hard',
    name: '어려움',
    sub: '지옥의 심장',
    desc: '두 배 넘게 단단하고 사나운 무리, 빨라진 보스 공세. 경험치는 0.9배 — 빌드를 끝까지 완성해야 산다.',
    color: '#ff6b5c',
    hpMul: 3.2,
    dmgMul: 2.35,
    spawnMul: 1.78,
    speedMul: 1.23,
    goldMul: 1.5,
    xpMul: 0.9,
    bossHpMul: 1.3,
    bossGapMul: 0.85,
    eliteEvery: 18,
    rampSec: 42,
  },
];

export const DEFAULT_DIFFICULTY = 'easy';
export const difficultyById = (id) => DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[0];

export const WORLD = { w: 2800, h: 2200 };

export const xpNeeded = (level) => Math.round(10 + (level - 1) * 6 + Math.floor(level / 4) * 5);

// ---------- PROJECT 5 PHASE C · 레벨업 방식 3종 (#42780) ----------
//  · manual   — 지금까지의 성장 곡선 그대로(매 레벨업마다 카드 3장 중 1장 선택). 엔진 기본값.
//  · growth   — 간편 성장. 레벨업 자체를 줄이고(같은 판 경험치에서 33회 → 18~22회), 한 번 고른 카드가
//               2단계 성장한다. 총 성장량은 기존과 비슷하게 유지하면서 선택창만 절반으로 줄이는 설계다.
//  · auto     — 자동 성장. 선택창을 띄우지 않고 정해진 우선순위로 즉시 적용한다(토스트만).
//  곡선 계수는 판당 레벨업 횟수를 실측으로 맞추기 위한 값이다(보고서 §검증 참조).
export const LEVEL_MODES = ['manual', 'growth', 'auto'];
export const DEFAULT_LEVEL_MODE = 'growth';
/** 간편 성장 곡선의 후반 가중치 — 1레벨 요구량은 그대로 두고 레벨이 오를수록 가파르게 만든다 */
export const GROWTH_CURVE_K = 0.15;
export const xpNeededGrowth = (level, k = GROWTH_CURVE_K) =>
  Math.round(xpNeeded(level) * (1 + Math.max(0, level - 1) * k));
/** 성장 모드별 경험치 요구량 */
export const xpNeededFor = (level, mode, k = GROWTH_CURVE_K) => (mode === 'manual' ? xpNeeded(level) : xpNeededGrowth(level, k));
/** 간편 성장에서 카드 한 장이 올려 주는 성장 단계 */
export const GROWTH_STEPS = 2;
export const normalizeLevelMode = (m) => (LEVEL_MODES.includes(m) ? m : DEFAULT_LEVEL_MODE);
