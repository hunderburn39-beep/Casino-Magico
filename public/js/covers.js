// Capas originais dos jogos, geradas em SVG (sem imagens externas).
// Cada capa: fundo em gradiente da cor do jogo, raios, padrão do tema,
// emblema com brilho e o nome em letras douradas.
const COVER_THEME = {
  'coral-dourado': { pattern: 'waves', emblem: '🐚' },
  'classic-slot': { pattern: 'dots', emblem: '🍒' },
  'farao-eterno': { pattern: 'zigzag', emblem: '🏺' },
  'reactor-rush': { pattern: 'hex', emblem: '⚛️' },
  'sugar-rush-1000': { pattern: 'dots', emblem: '🍬' },
  'templo-do-trovao': { pattern: 'zigzag', emblem: '⚡' },
  pantanal: { pattern: 'waves', emblem: '🐊' },
  halloween: { pattern: 'stars', emblem: '🎃' },
  'jardim-magico': { pattern: 'stars', emblem: '🍄' },
  'raspadinha-100x': { pattern: 'stripes', emblem: '🎟️' },
};

function coverPattern(kind, id) {
  switch (kind) {
    case 'dots': return `<pattern id="p${id}" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="11" cy="11" r="2.4" fill="#fff" opacity=".13"/></pattern>`;
    case 'hex': return `<pattern id="p${id}" width="28" height="48" patternUnits="userSpaceOnUse"><path d="M14 0l14 8v16l-14 8L0 24V8zM14 32l14 8v16" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="1.5"/></pattern>`;
    case 'zigzag': return `<pattern id="p${id}" width="30" height="18" patternUnits="userSpaceOnUse"><path d="M0 14l7.5-9 7.5 9 7.5-9 7.5 9" fill="none" stroke="#ffd977" stroke-opacity=".16" stroke-width="2"/></pattern>`;
    case 'waves': return `<pattern id="p${id}" width="40" height="20" patternUnits="userSpaceOnUse"><path d="M0 10q10-8 20 0t20 0" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="2"/></pattern>`;
    case 'stripes': return `<pattern id="p${id}" width="18" height="18" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="8" height="18" fill="#fff" opacity=".08"/></pattern>`;
    default: return `<pattern id="p${id}" width="46" height="46" patternUnits="userSpaceOnUse"><path d="M12 8l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6zM34 30l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" fill="#fff" opacity=".18"/></pattern>`;
  }
}

function cover(g, big = false) {
  if (g.cover) return `<img class="cover" src="${esc(big && g.coverWide ? g.coverWide : g.cover)}" alt="${esc(g.name)}" loading="lazy" style="width:100%;height:100%;object-fit:cover;object-position:50% 72%;display:block">`;
  const t = COVER_THEME[g.id] || { pattern: 'stars', emblem: g.art || '🎰' };
  const id = String(g.id).replace(/[^\w]/g, '');
  const W = big ? 400 : 200, H = 150;
  const rays = Array.from({ length: 12 }, (_, i) => {
    const a = i * 30 * Math.PI / 180, b = (i * 30 + 12) * Math.PI / 180, R = 320, cx = W / 2, cy = 62;
    return `<path d="M${cx} ${cy}L${cx + R * Math.cos(a)} ${cy + R * Math.sin(a)}L${cx + R * Math.cos(b)} ${cy + R * Math.sin(b)}z"/>`;
  }).join('');
  const name = esc(g.name), size = Math.min(big ? 30 : 22, (W - 24) / Math.max(6, g.name.length) * 1.7);
  return `<svg class="cover" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${name}">
    <defs>
      <radialGradient id="bg${id}" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="${g.color}" stop-opacity="1"/><stop offset=".55" stop-color="${g.color}" stop-opacity=".65"/><stop offset="1" stop-color="#0b0a10"/></radialGradient>
      <linearGradient id="gold${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff6cf"/><stop offset=".45" stop-color="#f2c14e"/><stop offset="1" stop-color="#b9781c"/></linearGradient>
      <radialGradient id="glow${id}"><stop offset="0" stop-color="#fff" stop-opacity=".55"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
      ${coverPattern(t.pattern, id)}
    </defs>
    <rect width="${W}" height="${H}" fill="url(#bg${id})"/>
    <g class="rays" fill="#fff" opacity=".07" style="transform-origin:${W / 2}px 62px">${rays}</g>
    <rect width="${W}" height="${H}" fill="url(#p${id})"/>
    <circle cx="${W / 2}" cy="60" r="${big ? 62 : 48}" fill="url(#glow${id})"/>
    <text x="${W / 2}" y="${big ? 82 : 78}" text-anchor="middle" font-size="${big ? 64 : 50}" class="emblem">${t.emblem}</text>
    <rect y="${H - 42}" width="${W}" height="42" fill="#000" opacity=".35"/>
    <text x="${W / 2}" y="${H - 14}" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="${size}" fill="url(#gold${id})" stroke="#3a2100" stroke-width="1" paint-order="stroke" letter-spacing=".5">${name}</text>
  </svg>`;
}
