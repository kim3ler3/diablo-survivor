// 무기/패시브 아이콘 — 인라인 SVG (외부 이미지 없이 선명하게)
const P = {
  arrow: `<path d="M4 20 L19 5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M13 4 h7 v7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 20 l1.5 -5.5 M4 20 l5.5 -1.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
  hammer: `<path d="M12 21 V11" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><rect x="5" y="4" width="14" height="7" rx="2" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M9 4 v7 M15 4 v7" stroke="currentColor" stroke-width="1.4" opacity=".6"/>`,
  orb: `<circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2.3"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><path d="M12 2 v3 M12 19 v3 M2 12 h3 M19 12 h3 M5 5 l2 2 M17 17 l2 2 M19 5 l-2 2 M7 17 l-2 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity=".8"/>`,
  bolt: `<path d="M13 2 L4 14 h6 l-1 8 l9 -12 h-6 z" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>`,
  spear: `<path d="M3 21 L18 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M17 3 l4 4 l-5 1 z" fill="currentColor"/><path d="M6 18 l-2 -2 M9 15 l-2 -2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity=".7"/>`,
  meteor: `<circle cx="10" cy="14" r="6" fill="currentColor" opacity=".9"/><path d="M14 9 L21 2 M16 12 L22 8 M11 8 L14 3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" opacity=".75"/>`,
  fist: `<path d="M5 11 v-4 a2 2 0 0 1 4 0 v3 a2 2 0 0 1 4 0 v-1 a2 2 0 0 1 4 0 v4 a6 6 0 0 1 -6 6 h-1 a5 5 0 0 1 -5 -5 z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M9 10 v-5 M13 10 v-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
  hourglass: `<path d="M6 3 h12 M6 21 h12" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M7 3 c0 5 5 6 5 9 c0 -3 5 -4 5 -9 z M7 21 c0 -5 5 -6 5 -9 c0 3 5 4 5 9 z" fill="currentColor"/>`,
  boot: `<path d="M7 3 v9 l-3 4 v4 h13 a4 4 0 0 0 4 -4 v-2 a3 3 0 0 0 -3 -3 h-4 l-3 -8 z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M4 17 h17" stroke="currentColor" stroke-width="1.8" opacity=".7"/>`,
  magnet: `<path d="M6 4 v8 a6 6 0 0 0 12 0 v-8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M6 4 h4 M14 4 h4" stroke="currentColor" stroke-width="3"/>`,
  heart: `<path d="M12 20 s-7 -4.5 -7 -9.5 a4 4 0 0 1 7 -2.5 a4 4 0 0 1 7 2.5 c0 5 -7 9.5 -7 9.5 z" fill="currentColor"/>`,
  plus: `<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7 v10 M7 12 h10" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>`,
  coin: `<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 7.5 v9 M9.5 10 h5 M9.5 13.5 h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`,
};

export function iconSvg(name, color = 'currentColor', size = 24) {
  const body = P[name] || P.plus;
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" style="color:${color}" aria-hidden="true">${body}</svg>`;
}
