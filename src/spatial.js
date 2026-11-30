// DARK SURVIVORS v2.8.7 (PHASE F) — 적 공간 인덱스 (균일 그리드)
//
// 왜 필요한가
//  · 투사체 충돌은 "모든 투사체 × 모든 적"(O(P×E))이었다. 후반에는 투사체 400 × 적 240 = 9.6만 회/스텝.
//  · 범위 공격(폭발·장판·부채·회전 밴드)도 매번 전 적을 훑었다.
//  · 적은 스텝마다 조금씩만 움직이므로, 위치가 바뀔 때만 그리드를 다시 만들고 질의는 주변 셀만 본다.
//
// 판정을 바꾸지 않는 방법
//  · 질의 결과(후보)를 **적 id 오름차순**으로 정렬해 돌려준다. 적 배열은 스폰 순서(＝id 오름차순)를
//    유지하므로, 후보를 id 순으로 도는 것은 기존 "enemies 배열을 처음부터 끝까지" 도는 것과 같다.
//    따라서 관통(pierce) 소모 순서·치명타 난수 소비 순서·피해 텍스트 병합 순서가 모두 그대로다.
//  · 후보 범위는 (질의 반경 + 그리드가 기억한 최대 적 반지름)이라, 실제로 닿는 적을 절대 놓치지 않는다.
const CELL = 64;
const byId = (a, b) => a.id - b.id;

export class EnemyGrid {
  constructor(worldW, worldH, cell = CELL) {
    this.cell = cell;
    this.cols = Math.ceil(worldW / cell) + 4;
    this.rows = Math.ceil(worldH / cell) + 4;
    this.buckets = new Array(this.cols * this.rows);
    for (let i = 0; i < this.buckets.length; i++) this.buckets[i] = [];
    this.maxR = 16;
    this.dirty = true;
    this.count = 0;
    this.builds = 0;
    this.candidates = 0; // 질의가 돌려준 후보 수 누적(진단용 — 판정에는 영향 없음)
    this.queries = 0;
  }

  /** 적 배열로 그리드를 다시 만든다(살아 있는 적만). O(N) */
  build(enemies) {
    const buckets = this.buckets;
    for (let i = 0; i < buckets.length; i++) if (buckets[i].length) buckets[i].length = 0;
    const cell = this.cell;
    const cols = this.cols;
    let maxR = 4;
    let n = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;
      let gx = (e.x / cell) | 0;
      let gy = (e.y / cell) | 0;
      if (gx < 0) gx = 0;
      else if (gx >= cols) gx = cols - 1;
      if (gy < 0) gy = 0;
      else if (gy >= this.rows) gy = this.rows - 1;
      buckets[gy * cols + gx].push(e);
      if (e.r > maxR) maxR = e.r;
      n++;
    }
    this.maxR = maxR;
    this.count = n;
    this.dirty = false;
    this.builds++;
    return this;
  }

  /** (x,y) 주변 pad 반경의 셀에 있는 적을 out 에 담는다(정렬 없음). 반환: 후보 수 */
  query(x, y, pad, out) {
    out.length = 0;
    const cell = this.cell;
    const cols = this.cols;
    const rows = this.rows;
    let x0 = ((x - pad) / cell) | 0;
    let x1 = ((x + pad) / cell) | 0;
    let y0 = ((y - pad) / cell) | 0;
    let y1 = ((y + pad) / cell) | 0;
    if (x0 < 0) x0 = 0;
    if (y0 < 0) y0 = 0;
    if (x1 >= cols) x1 = cols - 1;
    if (y1 >= rows) y1 = rows - 1;
    const buckets = this.buckets;
    for (let gy = y0; gy <= y1; gy++) {
      const row = gy * cols;
      for (let gx = x0; gx <= x1; gx++) {
        const b = buckets[row + gx];
        for (let i = 0; i < b.length; i++) out.push(b[i]);
      }
    }
    this.queries++;
    this.candidates += out.length;
    return out.length;
  }
}

export { byId };

/** 여러 곳에서 쓰는 후보 버퍼 풀 — 질의가 겹쳐도(폭발 안에서 다시 폭발 등) 서로 덮어쓰지 않는다. */
export class CandidatePool {
  constructor(size = 12) {
    this.pool = new Array(size);
    for (let i = 0; i < size; i++) this.pool[i] = [];
    this.next = 0;
  }
  take() {
    const b = this.pool[this.next % this.pool.length];
    this.next++;
    b.length = 0;
    return b;
  }
}
