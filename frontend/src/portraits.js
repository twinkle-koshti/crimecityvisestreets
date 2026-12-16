// Original inline SVG artwork for Crime City: Vice Streets: brand emblem, cartoon-human
// assassin portraits, level map previews and interface icons.

import { CHARACTERS, CHARACTERS_BY_ID, LEVEL_THEME_CSS, GUARD_TYPES } from './config.js';
import { tileCounts } from './levels.js';

function hex(color) {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export function brandEmblemSVG(className = '') {
  return `<svg class="${className}" viewBox="0 0 128 128" role="img" aria-label="Crime City: Vice Streets emblem">
  <defs>
    <linearGradient id="ns-sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2a1160"/>
      <stop offset="0.45" stop-color="#d53d79"/>
      <stop offset="0.75" stop-color="#ff7a59"/>
      <stop offset="1" stop-color="#ffd36b"/>
    </linearGradient>
    <linearGradient id="ns-sea" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ff8f7a"/>
      <stop offset="0.5" stop-color="#7a3aa0"/>
      <stop offset="1" stop-color="#1f3a8c"/>
    </linearGradient>
    <clipPath id="ns-clip"><rect x="4" y="4" width="120" height="120" rx="28"/></clipPath>
  </defs>
  <g clip-path="url(#ns-clip)">
    <rect x="4" y="4" width="120" height="120" fill="url(#ns-sky)"/>
    <circle cx="64" cy="76" r="30" fill="#ffe27a"/>
    <circle cx="64" cy="76" r="40" fill="#ffb36b" opacity="0.35"/>
    <rect x="4" y="86" width="120" height="42" fill="url(#ns-sea)"/>
    <path d="M4 88 Q22 82 40 88 T76 88 T124 88 V96 Q106 102 88 96 T52 96 T16 96 Z" fill="#ffd6e6" opacity="0.55"/>
    <path d="M12 96 Q30 92 48 96 T84 96 T120 96" fill="none" stroke="#4cecff" stroke-width="2.4" stroke-linecap="round" opacity="0.8"/>
    <!-- skyline -->
    <g fill="#2a1152">
      <rect x="10" y="62" width="14" height="28" rx="2"/>
      <rect x="26" y="52" width="12" height="38" rx="2"/>
      <rect x="92" y="54" width="13" height="36" rx="2"/>
      <rect x="106" y="66" width="14" height="24" rx="2"/>
    </g>
    <g fill="#ff5fc8">
      <rect x="14" y="68" width="3" height="4"/><rect x="19" y="76" width="3" height="4"/>
      <rect x="30" y="60" width="3" height="4"/><rect x="96" y="62" width="3" height="4"/>
      <rect x="101" y="70" width="3" height="4"/><rect x="111" y="72" width="3" height="4"/>
    </g>
    <g fill="#4cecff">
      <rect x="31" y="72" width="3" height="4"/><rect x="97" y="76" width="3" height="4"/>
    </g>
    <!-- palm -->
    <path d="M84 110 C82 94 82 82 78 72 C84 78 88 88 89 110 Z" fill="#1b0c3a"/>
    <g fill="#1b0c3a">
      <path d="M78 72 C68 64 58 64 52 70 C60 68 70 70 76 76 Z"/>
      <path d="M78 72 C72 60 60 56 52 58 C62 60 70 66 76 76 Z"/>
      <path d="M78 72 C86 60 98 58 106 62 C96 62 86 68 81 76 Z"/>
      <path d="M78 72 C88 66 100 68 108 74 C98 72 88 74 82 78 Z"/>
      <path d="M78 72 C76 62 80 54 86 50 C84 58 82 66 82 74 Z"/>
    </g>
    <!-- neon script wave -->
    <path d="M34 106 C42 98 50 114 58 106 C64 100 70 108 76 104" fill="none" stroke="#4cecff" stroke-width="4" stroke-linecap="round"/>
    <circle cx="100" cy="30" r="2.4" fill="#fff"/>
    <circle cx="24" cy="26" r="1.8" fill="#ffe27a"/>
  </g>
  <rect x="4" y="4" width="120" height="120" rx="28" fill="none" stroke="#ff5fc8" stroke-width="4"/>
</svg>`;
}

const COLORWAYS = {
  kestrel: {
    bgA: '#1b1050', bgB: '#ff6b5c', glow: '#4cfff0', accent: '#ff8a76',
    skin: '#d7a074', skinShade: '#b97f57', hair: '#2b1c15', hairHi: '#4d3224',
    jacket: '#0e8f95', jacketDark: '#0a5c66', shirt: '#f3ead8', trim: '#4cfff0',
    prop: 'daggers',
  },
  vesper: {
    bgA: '#22081b', bgB: '#b01e3c', glow: '#ffcf6a', accent: '#ff6b82',
    skin: '#b87a55', skinShade: '#96593b', hair: '#3a1816', hairHi: '#66302b',
    jacket: '#b01e3c', jacketDark: '#6c1228', shirt: '#221018', trim: '#ffc85a',
    prop: 'hat',
  },
  mistral: {
    bgA: '#0f1746', bgB: '#3d4ad8', glow: '#b8d4ff', accent: '#4ce6ff',
    skin: '#d9a47c', skinShade: '#b47f59', hair: '#e8ecff', hairHi: '#ffffff',
    jacket: '#3d4ad8', jacketDark: '#232c8c', shirt: '#f2f3fb', trim: '#4ce6ff',
    prop: 'scarf',
  },
};

export function assassinPortraitSVG(characterId) {
  const cfg = CHARACTERS_BY_ID[characterId] || CHARACTERS[0];
  const p = COLORWAYS[cfg.id] || COLORWAYS.kestrel;
  const uid = `pp-${cfg.id}`;
  const head = `
    <ellipse cx="100" cy="104" rx="40" ry="44" fill="${p.skin}"/>
    <ellipse cx="100" cy="104" rx="40" ry="44" fill="url(#${uid}-skin)"/>
    <ellipse cx="62" cy="108" rx="7" ry="10" fill="${p.skinShade}"/>
    <ellipse cx="138" cy="108" rx="7" ry="10" fill="${p.skinShade}"/>
    <path d="M64 96 Q74 90 86 95" fill="none" stroke="${p.hair}" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M136 96 Q126 90 114 95" fill="none" stroke="${p.hair}" stroke-width="4.5" stroke-linecap="round"/>
    <ellipse cx="81" cy="110" rx="9" ry="10.5" fill="#ffffff"/>
    <ellipse cx="119" cy="110" rx="9" ry="10.5" fill="#ffffff"/>
    <circle cx="82.5" cy="111.5" r="5.4" fill="#2b1a12"/>
    <circle cx="117.5" cy="111.5" r="5.4" fill="#2b1a12"/>
    <circle cx="84" cy="109" r="1.9" fill="#ffffff"/>
    <circle cx="119" cy="109" r="1.9" fill="#ffffff"/>
    <circle cx="80.5" cy="114" r="1" fill="${p.glow}" opacity="0.8"/>
    <circle cx="115.5" cy="114" r="1" fill="${p.glow}" opacity="0.8"/>
    <path d="M100 114 Q96 126 100 129 Q104 126 103 121" fill="none" stroke="${p.skinShade}" stroke-width="2.6" stroke-linecap="round"/>
    <ellipse cx="80" cy="127" rx="8" ry="4.4" fill="#ff8f7a" opacity="0.32"/>
    <ellipse cx="120" cy="127" rx="8" ry="4.4" fill="#ff8f7a" opacity="0.32"/>`;

  const mouth = cfg.id === 'vesper'
    ? `<path d="M88 139 Q100 146 112 138 Q100 152 88 139 Z" fill="#c9304b"/>
       <path d="M88 139 Q100 143 112 138" fill="none" stroke="#7c1830" stroke-width="1.6" stroke-linecap="round"/>`
    : cfg.id === 'mistral'
      ? `<path d="M89 140 Q100 149 111 140" fill="none" stroke="#8a4a48" stroke-width="3.2" stroke-linecap="round"/>`
      : `<path d="M88 140 Q100 148 112 139" fill="none" stroke="#8a4a48" stroke-width="3.4" stroke-linecap="round"/>`;

  const hairBack = cfg.id === 'vesper'
    ? `<path d="M56 92 C48 110 48 134 58 152 C62 138 64 120 68 106 Z" fill="${p.hair}"/>
       <path d="M144 92 C152 110 152 134 142 152 C138 138 136 120 132 106 Z" fill="${p.hair}"/>`
    : cfg.id === 'mistral'
      ? `<path d="M132 64 C164 58 176 84 160 110 C150 94 142 82 126 76 Z" fill="${p.hair}"/>
         <path d="M136 72 C158 72 166 90 154 106 C148 94 140 86 130 82 Z" fill="${p.hairHi}" opacity="0.7"/>`
      : '';

  const hairTop = cfg.id === 'vesper'
    ? `<path d="M60 98 C58 66 78 52 100 52 C122 52 142 66 140 98 C132 82 120 74 100 74 C80 74 68 82 60 98 Z" fill="${p.hair}"/>
       <path d="M72 74 C82 64 118 64 128 74 C118 70 82 70 72 74 Z" fill="${p.hairHi}" opacity="0.8"/>`
    : cfg.id === 'mistral'
      ? `<path d="M58 100 C54 66 76 50 100 50 C124 50 146 66 142 100 C134 80 120 72 100 72 C80 72 66 80 58 100 Z" fill="${p.hair}"/>
         <path d="M86 56 C78 42 88 30 104 28 C98 38 98 48 104 58 Z" fill="${p.hair}"/>
         <path d="M74 68 C84 60 116 60 126 68 C114 64 86 64 74 68 Z" fill="${p.hairHi}" opacity="0.85"/>`
      : `<path d="M58 98 C56 66 74 52 100 52 C126 52 144 66 142 98 C132 80 118 74 104 72 C96 84 80 86 70 100 Z" fill="${p.hair}"/>
         <path d="M84 58 C92 48 110 46 122 56 C112 54 96 56 86 64 Z" fill="${p.hairHi}" opacity="0.85"/>`;

  const hat = cfg.id === 'vesper'
    ? `<ellipse cx="100" cy="70" rx="72" ry="15" fill="${p.jacketDark}"/>
       <ellipse cx="100" cy="66" rx="70" ry="14" fill="${p.jacket}"/>
       <path d="M64 66 C64 38 80 26 100 26 C120 26 136 38 136 66 Z" fill="${p.jacket}"/>
       <path d="M64 60 Q100 52 136 60 L136 67 Q100 59 64 67 Z" fill="${p.trim}"/>
       <path d="M128 60 C142 54 152 46 156 36 C144 42 134 48 126 54 Z" fill="${p.trim}"/>
       <circle cx="128" cy="60" r="4" fill="${p.trim}"/>`
    : '';

  const headset = cfg.id === 'kestrel'
    ? `<path d="M58 96 C50 60 76 44 100 44 C124 44 150 60 142 96" fill="none" stroke="${p.jacketDark}" stroke-width="6" stroke-linecap="round"/>
       <rect x="50" y="94" width="14" height="22" rx="7" fill="${p.jacketDark}"/>
       <rect x="136" y="94" width="14" height="22" rx="7" fill="${p.jacketDark}"/>
       <circle cx="57" cy="105" r="3.4" fill="${p.glow}"/>
       <path d="M64 116 Q76 128 90 128" fill="none" stroke="${p.jacketDark}" stroke-width="4" stroke-linecap="round"/>
       <circle cx="91" cy="128" r="4" fill="${p.trim}"/>`
    : '';

  const body = `
    <path d="M22 232 C24 182 58 162 100 162 C142 162 176 182 178 232 Z" fill="${p.jacket}"/>
    <path d="M62 164 L100 214 L138 164 C126 158 114 156 100 156 C86 156 74 158 62 164 Z" fill="${p.shirt}"/>
    <path d="M64 166 L46 196 L58 204 L82 178 Z" fill="${p.jacketDark}"/>
    <path d="M136 166 L154 196 L142 204 L118 178 Z" fill="${p.jacketDark}"/>`;

  const props = cfg.id === 'kestrel'
    ? `<path d="M58 176 Q100 206 142 176" fill="none" stroke="${p.accent}" stroke-width="9" stroke-linecap="round"/>
       <path d="M142 176 C158 186 164 204 154 222 C150 208 142 198 132 192 Z" fill="${p.accent}"/>
       <path d="M30 206 L16 168 L28 172 L36 198 Z" fill="#dfe7ee" stroke="${p.glow}" stroke-width="2"/>
       <path d="M172 206 L186 168 L174 172 L166 198 Z" fill="#dfe7ee" stroke="${p.glow}" stroke-width="2"/>
       <rect x="46" y="188" width="8" height="10" rx="2" fill="${p.trim}"/>`
    : cfg.id === 'vesper'
      ? `<path d="M50 172 C40 196 42 216 54 232 L74 232 L62 186 Z" fill="${p.jacketDark}"/>
         <path d="M150 172 C160 196 158 216 146 232 L126 232 L138 186 Z" fill="${p.jacketDark}"/>
         <path d="M84 170 L100 210 L116 170" fill="none" stroke="${p.trim}" stroke-width="4"/>
         <circle cx="100" cy="196" r="6" fill="${p.trim}"/>
         <path d="M26 206 C14 190 14 176 20 162 C24 176 30 188 36 198 Z" fill="#ffcf6a" stroke="#fff0c0" stroke-width="1.5"/>
         <path d="M174 206 C186 190 186 176 180 162 C176 176 170 188 164 198 Z" fill="#ffcf6a" stroke="#fff0c0" stroke-width="1.5"/>`
      : `<path d="M46 168 C28 190 28 216 40 232 L64 232 C54 210 54 190 64 172 Z" fill="${p.jacket}"/>
         <path d="M154 168 C172 190 172 216 160 232 L136 232 C146 210 146 190 136 172 Z" fill="${p.jacket}"/>
         <path d="M58 176 Q100 208 142 176" fill="none" stroke="${p.shirt}" stroke-width="10" stroke-linecap="round"/>
         <path d="M142 176 C160 182 174 196 178 216 C166 204 152 196 134 192 Z" fill="${p.shirt}"/>
         <path d="M142 184 C156 190 166 202 168 216" fill="none" stroke="${p.trim}" stroke-width="3" stroke-linecap="round"/>
         <path d="M30 204 C18 190 16 176 20 162 C26 176 32 188 38 198 Z" fill="${p.trim}"/>
         <path d="M170 204 C182 190 184 176 180 162 C174 176 168 188 162 198 Z" fill="${p.trim}"/>
         <circle cx="100" cy="196" r="7" fill="${p.trim}"/>`;

  const hairFront = cfg.id === 'vesper'
    ? `<path d="M70 92 C74 80 86 76 96 82 C90 90 82 96 74 100 Z" fill="${p.hair}"/>
       <path d="M130 92 C126 80 114 76 104 82 C110 90 118 96 126 100 Z" fill="${p.hair}"/>`
    : cfg.id === 'mistral'
      ? `<path d="M66 96 C74 78 92 72 104 78 C94 86 84 94 76 104 Z" fill="${p.hair}"/>
         <path d="M116 80 C126 86 132 94 134 104 C124 96 114 90 106 88 Z" fill="${p.hair}"/>
         <path d="M66 96 C74 80 90 74 102 78" fill="none" stroke="${p.hairHi}" stroke-width="3" stroke-linecap="round" opacity="0.8"/>`
      : `<path d="M62 98 C68 80 84 72 102 74 C94 84 82 92 72 102 Z" fill="${p.hair}"/>
         <path d="M104 72 C120 70 134 80 140 96 C130 88 116 84 102 84 Z" fill="${p.hair}"/>
         <path d="M72 84 C82 74 98 70 110 74" fill="none" stroke="${p.hairHi}" stroke-width="3" stroke-linecap="round" opacity="0.85"/>`;

  return `<svg viewBox="0 0 200 230" role="img" aria-label="${cfg.name} portrait">
  <defs>
    <linearGradient id="${uid}-bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${p.bgA}"/>
      <stop offset="1" stop-color="${p.bgB}"/>
    </linearGradient>
    <linearGradient id="${uid}-skin" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.14"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.12"/>
    </linearGradient>
    <clipPath id="${uid}-clip"><rect width="200" height="230" rx="18"/></clipPath>
  </defs>
  <g clip-path="url(#${uid}-clip)">
    <rect width="200" height="230" fill="url(#${uid}-bg)"/>
    <circle cx="100" cy="118" r="86" fill="#ffd36b" opacity="0.18"/>
    <circle cx="100" cy="118" r="62" fill="#ffffff" opacity="0.08"/>
    <path d="M0 198 L200 174 L200 230 L0 230 Z" fill="#120a2c" opacity="0.55"/>
    <path d="M0 196 L200 172" stroke="${p.glow}" stroke-width="2.5" opacity="0.5"/>
    <g fill="#120a2c" opacity="0.5">
      <rect x="12" y="150" width="16" height="52" rx="2"/>
      <rect x="172" y="140" width="18" height="62" rx="2"/>
    </g>
    ${hairBack}
    ${body}
    ${props}
    <path d="M90 152 L90 170 Q100 178 110 170 L110 152 Z" fill="${p.skinShade}"/>
    ${head}
    ${mouth}
    ${hairTop}
    ${hairFront}
    ${hat}
    ${headset}
    <circle cx="36" cy="42" r="3" fill="${p.glow}" opacity="0.8"/>
    <circle cx="166" cy="54" r="2.2" fill="${p.accent}" opacity="0.75"/>
    <path d="M24 62 L32 54 M28 46 L28 46.5" stroke="#ffffff" stroke-width="2" stroke-linecap="round" opacity="0.5"/>
  </g>
  <rect x="6" y="6" width="188" height="218" rx="15" fill="none" stroke="${p.glow}" stroke-opacity="0.45" stroke-width="2.5"/>
</svg>`;
}

export function mapPreviewSVG(level, opts = {}) {
  const themeCss = LEVEL_THEME_CSS[level.themeId] || { accent: '#ff5fc8', secondary: '#4cecff' };
  const rows = level.map.length;
  const cols = level.map[0].length;
  const cell = 10;
  const w = cols * cell;
  const h = rows * cell;
  const accent = opts.accent || themeCss.accent;
  const walls = [];
  const crates = [];
  const extras = [];
  level.map.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      const x = c * cell;
      const y = r * cell;
      if (ch === '#') walls.push(`<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.5"/>`);
      else if (ch === 'C') crates.push(`<rect x="${x + 0.8}" y="${y + 0.8}" width="${cell - 1.6}" height="${cell - 1.6}" rx="1.5"/>`);
      else if (ch === 'H') extras.push(`<circle cx="${x + cell / 2}" cy="${y + cell / 2}" r="3.4" fill="#b388ff" opacity="0.8"/>`);
      else if (ch === 'c') extras.push(`<circle cx="${x + cell / 2}" cy="${y + cell / 2}" r="1.8" fill="#ffd36b"/>`);
      else if (ch === 'g') extras.push(`<rect x="${x + cell / 2 - 1.8}" y="${y + cell / 2 - 1.8}" width="3.6" height="3.6" fill="#4cecff" transform="rotate(45 ${x + cell / 2} ${y + cell / 2})"/>`);
      else if (ch === 'I') extras.push(`<rect x="${x + cell / 2 - 2.6}" y="${y + cell / 2 - 2.6}" width="5.2" height="5.2" rx="1" fill="#ff5fc8" stroke="#ffd6f1" stroke-width="0.6" transform="rotate(45 ${x + cell / 2} ${y + cell / 2})"/>`);
      else if (ch === 'S') extras.push(`<circle cx="${x + cell / 2}" cy="${y + cell / 2}" r="3.2" fill="none" stroke="#5ff0c8" stroke-width="1.8"/>`);
      else if (ch === 'E') extras.push(`<rect x="${x + 2}" y="${y + 2}" width="${cell - 4}" height="${cell - 4}" rx="2" fill="none" stroke="${accent}" stroke-width="1.8"/>`);
    });
  });
  const routes = level.guards
    .map((g) => {
      if (!g.route || g.route.length < 2) return '';
      const pts = g.route
        .map(([c, r]) => `${c * cell + cell / 2},${r * cell + cell / 2}`)
        .join(' ');
      const col = g.type === 'warden' ? '#ff9c58' : g.type === 'scout' ? '#ff6b8a' : '#ffd36b';
      const first = g.route[0];
      const cx = first[0] * cell + cell / 2;
      const cy = first[1] * cell + cell / 2;
      const r = g.type === 'warden' ? 2.6 : 2.1;
      const targetMark = g.target
        ? `<circle cx="${cx}" cy="${cy}" r="${r + 1.6}" fill="none" stroke="#ffd36b" stroke-width="1.2"/>`
        : '';
      return `<polyline points="${pts}" fill="none" stroke="${col}" stroke-width="1" stroke-dasharray="2 2" opacity="${g.target ? 0.82 : 0.58}"/>
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="${col}"/>${targetMark}`;
    })
    .join('');
  return `<svg class="map-preview" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${level.name} map preview">
    <defs>
      <linearGradient id="mp-${level.id}" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#241250"/>
        <stop offset="1" stop-color="#3b1a64"/>
      </linearGradient>
    </defs>
    <rect width="${w}" height="${h}" rx="4" fill="url(#mp-${level.id})"/>
    <g fill="#5b3a9c" opacity="0.95">${walls.join('')}</g>
    <g fill="#ff9a5c" stroke="#ffd36b" stroke-opacity="0.5" stroke-width="0.6">${crates.join('')}</g>
    ${routes}
    ${extras.join('')}
  </svg>`;
}

export function iconSVG(name) {
  const paths = {
    coin: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10.2h4M9.5 13.8h4"/>',
    gem: '<path d="M12 3l7 6-7 12-7-12z"/><path d="M5 9h14M12 3l-3 6 3 12 3-12-3-6z"/>',
    enemy: '<circle cx="12" cy="8" r="3.2"/><path d="M5 20c0-4 3.2-6 7-6s7 2 7 6"/><path d="M9 7.5h1.5M13.5 7.5H15"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    eye: '<path d="M2 12c3-5 6.5-7 10-7s7 2 10 7c-3 5-6.5 7-10 7S5 17 2 12z"/><circle cx="12" cy="12" r="3"/>',
    sound: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 9c1.5 1.5 1.5 4.5 0 6M18.5 6.5c3 3 3 8 0 11"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 9l5 6M21 9l-5 6"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
    pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
    play: '<path d="M8 5l12 7-12 7z"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
    trophy: '<path d="M8 4h8v4a4 4 0 01-8 0V4z"/><path d="M8 6H4c0 3 1.5 5 4 5M16 6h4c0 3-1.5 5-4 5M12 12v5M8 20h8M9.5 17h5"/>',
    chart: '<path d="M4 20V4"/><path d="M4 20h16"/><rect x="7" y="12" width="3" height="5" rx="0.5"/><rect x="12" y="8" width="3" height="9" rx="0.5"/><rect x="17" y="5" width="3" height="12" rx="0.5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    restart: '<path d="M4 12a8 8 0 101.8-5.1"/><path d="M4 4v5h5"/>',
    skull: '<path d="M12 3a8 8 0 00-8 8c0 3 1.7 5.2 4 6.3V21h8v-3.7c2.3-1.1 4-3.3 4-6.3a8 8 0 00-8-8z"/><circle cx="9" cy="11" r="1.6"/><circle cx="15" cy="11" r="1.6"/><path d="M10.5 17.5v2M13.5 17.5v2"/>',
    hide: '<path d="M3 18c3-6 6-9 9-9s6 3 9 9"/><path d="M6.5 18c1.8-3.5 3.6-5 5.5-5s3.7 1.5 5.5 5"/>',
    dash: '<path d="M4 12h9M9 7l5 5-5 5"/><path d="M17 6l3 6-3 6"/>',
    veil: '<path d="M12 3c4 3 6 7 6 11a6 6 0 01-12 0c0-4 2-8 6-11z"/><path d="M9 13h6M10.5 10.5h3"/>',
    gale: '<path d="M3 8h10a3 3 0 10-3-3"/><path d="M3 13h15a3 3 0 11-3 3"/><path d="M3 18h7"/>',
    heart: '<path d="M12 20s-7-4.4-7-9.5A4 4 0 0112 7a4 4 0 017 3.5C19 15.6 12 20 12 20z"/>',
    check: '<path d="M4 12l5 5 11-11"/>',
    spark: '<path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.4 8-8 10-4.6-2-8-5-8-10V6z"/>',
    keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h1M10 10h1M14 10h1M18 10h.5M7 14h10"/>',
    touch: '<rect x="7" y="2" width="10" height="20" rx="2"/><circle cx="12" cy="18" r="1"/>',
    sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>',
    moon: '<path d="M20 14.5A8.5 8.5 0 019.5 4 7 7 0 1020 14.5z"/>',
    jump: '<path d="M12 20V8"/><path d="M7 12l5-5 5 5"/><path d="M5 21h14"/>',
    parachute: '<path d="M3 11a9 9 0 0118 0z"/><path d="M12 11v7"/><path d="M9 18h6"/><path d="M7 11c1.6 1 3.3 0 5-3 1.7 3 3.4 4 5 3"/>',
    car: '<path d="M4 15l1.6-4.5A3 3 0 018.4 8h7.2a3 3 0 012.8 2.5L20 15"/><path d="M3 15h18v4h-3v-2H6v2H3z"/><circle cx="7.5" cy="15" r="1.3"/><circle cx="16.5" cy="15" r="1.3"/>',
    speed: '<path d="M4 18a8 8 0 1116 0"/><path d="M12 18l4.5-5"/><circle cx="12" cy="18" r="1.4"/>',
    interact: '<path d="M9 11V5.5a1.5 1.5 0 013 0V10m0-1.5a1.5 1.5 0 013 0V11m0-1a1.5 1.5 0 013 0v4a6 6 0 01-6 6h-1.5a5 5 0 01-4-2L5 14a1.6 1.6 0 012.4-2.1L9 13"/>',
    palette: '<circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1.4"/><circle cx="12" cy="7.5" r="1.4"/><circle cx="15.5" cy="10" r="1.4"/><path d="M12 21a2.6 2.6 0 010-5.2c1.2 0 1.8-.8 1.8-1.8"/>',
  };
  return `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.spark}</svg>`;
}

export function difficultyPips(level) {
  let out = '';
  for (let i = 1; i <= 5; i++) {
    out += `<span class="pip ${i <= level.difficulty ? 'on' : ''}"></span>`;
  }
  return out;
}

export function levelSummaryStats(level) {
  const counts = tileCounts(level);
  return {
    guards: level.guards.length,
    coins: counts.coins,
    gems: counts.gems,
    hides: counts.hides,
    intel: counts.intel || 0,
  };
}
