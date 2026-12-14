// Original cartoon hero portraits used by the menu hero cards.
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

function eyes(cx, cy, gap, iris, opts = {}) {
  const { rx = 5.2, ry = 6.4, pupil = '#141826', highlight = '#ffffff' } = opts;
  const lx = cx - gap;
  const rxx = cx + gap;
  return `
    <g>
      <ellipse cx="${lx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#f7fbff"/>
      <ellipse cx="${rxx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#f7fbff"/>
      <circle cx="${lx + 1.1}" cy="${cy + 0.4}" r="${rx * 0.58}" fill="${iris}"/>
      <circle cx="${rxx + 1.1}" cy="${cy + 0.4}" r="${rx * 0.58}" fill="${iris}"/>
      <circle cx="${lx + 1.1}" cy="${cy + 0.4}" r="${rx * 0.3}" fill="${pupil}"/>
      <circle cx="${rxx + 1.1}" cy="${cy + 0.4}" r="${rx * 0.3}" fill="${pupil}"/>
      <circle cx="${lx + 2.5}" cy="${cy - 1.7}" r="1.5" fill="${highlight}"/>
      <circle cx="${rxx + 2.5}" cy="${cy - 1.7}" r="1.5" fill="${highlight}"/>
    </g>`;
}

function baseBody(hero) {
  const suit = hex(hero.suit);
  const trim = hex(hero.trim);
  const accent = hex(hero.accent);
  return `
    <path d="M18 140 C18 112 34 100 60 100 C86 100 102 112 102 140 Z" fill="${suit}"/>
    <path d="M44 102 L60 122 L76 102 L69 100 L60 110 L51 100 Z" fill="${accent}"/>
    <rect x="52" y="86" width="16" height="18" rx="7" fill="${hex(hero.skin)}"/>
    <path d="M40 112 L48 112 L45 124 L52 124 L39 140 L43 128 L36 128 Z" fill="${trim}" opacity="0.75"/>`;
}

function blazePortrait(hero) {
  const suit = hex(hero.suit);
  const accent = hex(hero.accent);
  const secondary = hex(hero.secondary);
  const skin = hex(hero.skin);
  const hair = hex(hero.hair);
  return `
    <defs>
      <linearGradient id="bg-blaze" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#3a1206"/><stop offset="1" stop-color="#12060a"/>
      </linearGradient>
    </defs>
    <rect width="120" height="140" fill="url(#bg-blaze)"/>
    <circle cx="60" cy="74" r="46" fill="${suit}" opacity="0.18"/>
    ${baseBody(hero)}
    <path d="M18 128 C24 116 34 112 42 116 C34 108 24 104 14 108 Z" fill="${secondary}" opacity="0.8"/>
    <path d="M102 128 C96 116 86 112 78 116 C86 108 96 104 106 108 Z" fill="${secondary}" opacity="0.8"/>
    <path d="M60 112 L54 126 L60 142 L66 126 Z" fill="${accent}"/>
    <path d="M60 114 L56 124 L60 134 L64 124 Z" fill="#fff2b0"/>
    <ellipse cx="60" cy="64" rx="29" ry="31" fill="${skin}"/>
    <path d="M31 58 C29 34 44 22 62 22 C80 22 93 34 90 58 C86 46 80 40 72 38 C76 48 74 58 70 64 C68 54 62 48 54 46 C52 54 46 62 39 66 C36 62 33 60 31 58 Z" fill="${hair}"/>
    <path d="M38 44 C34 28 44 18 56 16 C50 24 52 32 58 36 C56 24 66 14 78 12 C70 22 72 30 78 38 C84 32 90 34 94 40 C84 30 78 26 68 28 C60 30 54 38 52 46 Z" fill="${secondary}"/>
    <path d="M44 42 C40 30 46 22 54 20 C49 28 52 36 60 40 C58 30 64 20 74 16 C68 26 72 34 80 42 Z" fill="${accent}" opacity="0.9"/>
    <path d="M36 66 C40 54 80 54 84 66" fill="none" stroke="${secondary}" stroke-width="3" stroke-linecap="round" opacity="0.35"/>
    ${eyes(60, 68, 12, hex(hero.eye))}
    <path d="M37 58 C42 54 48 54 52 57" fill="none" stroke="${hair}" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M83 58 C78 54 72 54 68 57" fill="none" stroke="${hair}" stroke-width="3.2" stroke-linecap="round"/>
    <ellipse cx="44" cy="78" rx="4" ry="2.2" fill="#ff8f70" opacity="0.45"/>
    <ellipse cx="76" cy="78" rx="4" ry="2.2" fill="#ff8f70" opacity="0.45"/>
    <path d="M50 82 C55 89 65 89 70 82" fill="none" stroke="#7a2d1a" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M88 98 C98 96 106 102 104 112 C100 106 94 104 86 106 Z" fill="${accent}"/>
    <circle cx="98" cy="106" r="2.4" fill="#fff2b0"/>`;
}

function voltPortrait(hero) {
  const suit = hex(hero.suit);
  const accent = hex(hero.accent);
  const secondary = hex(hero.secondary);
  const skin = hex(hero.skin);
  const hair = hex(hero.hair);
  const energy = hex(hero.energy);
  return `
    <defs>
      <linearGradient id="bg-volt" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#082449"/><stop offset="1" stop-color="#060b18"/>
      </linearGradient>
    </defs>
    <rect width="120" height="140" fill="url(#bg-volt)"/>
    <circle cx="60" cy="74" r="46" fill="${suit}" opacity="0.22"/>
    ${baseBody(hero)}
    <path d="M60 108 L51 124 L59 124 L54 140 L71 120 L62 120 L67 108 Z" fill="${secondary}"/>
    <path d="M60 112 L56 122 L60 122 L58 132 L66 121 L61 121 L64 112 Z" fill="#fff8c4"/>
    <ellipse cx="60" cy="64" rx="28" ry="30" fill="${skin}"/>
    <path d="M33 54 C32 34 44 22 60 20 C78 22 90 34 88 54 C84 42 78 36 70 34 C74 28 72 22 68 18 C66 28 60 34 52 34 C46 36 40 44 38 54 Z" fill="${hair}"/>
    <path d="M44 34 L40 18 L52 28 Z M58 28 L58 10 L67 26 Z M72 30 L82 16 L80 32 Z M36 42 L26 30 L38 36 Z M84 42 L94 30 L84 36 Z" fill="${energy}" opacity="0.9"/>
    <path d="M34 58 C34 40 46 30 60 30 C74 30 86 40 86 58" fill="none" stroke="${hex(hero.trim)}" stroke-width="7" stroke-linecap="round"/>
    <ellipse cx="46" cy="49" rx="10" ry="7.5" fill="#0b1a2e" stroke="${accent}" stroke-width="3"/>
    <ellipse cx="74" cy="49" rx="10" ry="7.5" fill="#0b1a2e" stroke="${accent}" stroke-width="3"/>
    <ellipse cx="46" cy="49" rx="6" ry="4.2" fill="${energy}" opacity="0.85"/>
    <ellipse cx="74" cy="49" rx="6" ry="4.2" fill="${energy}" opacity="0.85"/>
    <path d="M40 48 C42 45 46 45 49 47" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/>
    <path d="M68 48 C70 45 74 45 77 47" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-linecap="round" opacity="0.8"/>
    ${eyes(60, 70, 12, hex(hero.eye))}
    <path d="M38 61 C43 58 48 58 52 61" fill="none" stroke="${hex(hero.eye)}" stroke-width="3" stroke-linecap="round"/>
    <path d="M82 61 C77 58 72 58 68 61" fill="none" stroke="${hex(hero.eye)}" stroke-width="3" stroke-linecap="round"/>
    <path d="M50 84 C56 88 66 88 72 82" fill="none" stroke="#5a3a22" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M20 116 L30 108 L34 114 L24 122 Z" fill="${accent}" opacity="0.8"/>
    <path d="M100 116 L90 108 L86 114 L96 122 Z" fill="${accent}" opacity="0.8"/>`;
}

function novaPortrait(hero) {
  const suit = hex(hero.suit);
  const accent = hex(hero.accent);
  const secondary = hex(hero.secondary);
  const skin = hex(hero.skin);
  const hair = hex(hero.hair);
  const trim = hex(hero.trim);
  const energy = hex(hero.energy);
  return `
    <defs>
      <linearGradient id="bg-nova" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#241048"/><stop offset="1" stop-color="#08060f"/>
      </linearGradient>
      <radialGradient id="cosmic-nova" cx="0.5" cy="0.45" r="0.6">
        <stop offset="0" stop-color="${energy}" stop-opacity="0.8"/>
        <stop offset="1" stop-color="${secondary}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="120" height="140" fill="url(#bg-nova)"/>
    <circle cx="60" cy="70" r="52" fill="url(#cosmic-nova)"/>
    <circle cx="20" cy="24" r="1.6" fill="#fff"/><circle cx="100" cy="20" r="1.2" fill="#fff"/><circle cx="104" cy="60" r="1.4" fill="#ffd6ef"/>
    <circle cx="14" cy="72" r="1.2" fill="#c9b6ff"/><circle cx="88" cy="14" r="1" fill="#fff"/>
    ${baseBody(hero)}
    <path d="M30 108 C40 102 48 102 54 110 L52 122 L36 118 Z" fill="${accent}" opacity="0.85"/>
    <path d="M90 108 C80 102 72 102 66 110 L68 122 L84 118 Z" fill="${accent}" opacity="0.85"/>
    <path d="M60 112 L57 119 L60 126 L63 119 Z" fill="#fff0fa"/>
    <circle cx="60" cy="64" r="32" fill="${trim}" stroke="${accent}" stroke-width="3"/>
    <ellipse cx="60" cy="68" rx="25" ry="26" fill="${skin}"/>
    <path d="M33 60 C36 36 48 24 60 24 C74 24 86 38 87 60 C80 46 72 40 60 40 C48 40 40 48 33 60 Z" fill="${hair}"/>
    <path d="M38 48 C44 36 52 32 60 32 C68 32 78 38 82 50 C74 42 66 40 60 42 C52 42 44 44 38 48 Z" fill="${suit}"/>
    <path d="M52 34 C56 28 64 28 68 34 C64 38 56 38 52 34 Z" fill="${accent}"/>
    <circle cx="60" cy="41" r="4" fill="${energy}"/>
    <path d="M54 42 L57 46 L60 41 L63 46 L66 42 Z" fill="${accent}" opacity="0.75"/>
    <ellipse cx="60" cy="64" rx="16" ry="6" fill="${suit}" opacity="0.18"/>
    <path d="M43 62 C46 57 53 57 56 62 C53 67 46 67 43 62 Z" fill="${suit}" opacity="0.55"/>
    <path d="M64 62 C67 57 74 57 77 62 C74 67 67 67 64 62 Z" fill="${suit}" opacity="0.55"/>
    ${eyes(60, 68, 11, hex(hero.eye))}
    <path d="M38 57 C43 53 49 53 53 57" fill="none" stroke="${accent}" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M82 57 C77 53 71 53 67 57" fill="none" stroke="${accent}" stroke-width="2.8" stroke-linecap="round"/>
    <circle cx="45" cy="79" r="1.6" fill="${accent}" opacity="0.75"/>
    <circle cx="75" cy="79" r="1.6" fill="${accent}" opacity="0.75"/>
    <path d="M52 82 C56 87 64 87 68 82" fill="none" stroke="#6a2a4a" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M32 132 L36 118 L42 124 L44 110 L49 122 L52 132 Z" fill="${accent}" opacity="0.5"/>
    <path d="M88 132 L84 118 L78 124 L76 110 L71 122 L68 132 Z" fill="${accent}" opacity="0.5"/>`;
}

export function heroPortrait(hero) {
  const id = hero?.id || 'blaze';
  const inner =
    id === 'volt' ? voltPortrait(hero) : id === 'nova' ? novaPortrait(hero) : blazePortrait(hero);
  return `<svg viewBox="0 0 120 140" width="120" height="140" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${String(hero?.name || 'Hero')} portrait" focusable="false">${inner}</svg>`;
}
