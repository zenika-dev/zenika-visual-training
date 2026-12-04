/* Projection isométrique et formes de base, en SVG. */
import type {
  BlockShape,
  BlockSpec,
  CardSpec,
  CylSpec,
  LogSpec,
  PadSpec,
  Pt,
  RichLine,
  ServerSpec,
  Size,
  Spec,
} from './types';
import { ICONS, type IconName } from './icons';

export const S = 24; // demi-largeur écran d'une unité de grille
export const CELL = 0.9; // pas d'une case de log
export const P = (x: number, y: number, z = 0): Pt => [(x - y) * S, ((x + y) * S) / 2 - z * S];

export const INK = '#1d1b18';
/**
 * Palette de la scène, déclinée de la charte Zenika (rouge #DF2147, soleil #F4C042 → #EB8581,
 * violet #A188EF → #7C86E9). Les objets sont des autocollants clairs cernés d'encre :
 * les teintes de remplissage restent claires pour garder le texte lisible.
 */
export const COL = {
  white: '#ffffff',
  cream: '#f1f1f4',
  grey: '#d6d6dc',
  greyD: '#9d9da6',
  orange: '#f8cf98',
  yellow: '#f7d777',
  blue: '#b4bbf4',
  purple: '#cbc0f7',
  green: '#b5e3bb',
  pink: '#f5b3bf',
  red: '#df2147',
  greenD: '#2f9e55',
  gold: '#f2b153',
} as const;

// couleurs génériques de messages
export const KEYS = ['#f2b153', '#7c86e9', '#a188ef', '#6fcf7f', '#eb8581', '#f4c042'] as const;

/** Largeur moyenne d'un caractère en Nunito gras, en fraction de la taille de police. */
export const CHAR_W = 0.58;

const NS = 'http://www.w3.org/2000/svg';
type AttrValue = string | number | null | undefined;

/** Crée un élément SVG ; les attributs `null` ou `undefined` sont ignorés. */
export function el<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, AttrValue> = {},
  parent?: Element,
): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs))
    if (v !== null && v !== undefined) e.setAttribute(k, String(v));
  if (parent) parent.appendChild(e);
  return e;
}

type P3 = readonly [number, number, number];
const pts = (list: readonly P3[]): string =>
  list
    .map(([x, y, z]) =>
      P(x, y, z)
        .map((n) => n.toFixed(1))
        .join(','),
    )
    .join(' ');

/** Assombrit (f < 1) ou éclaircit (f > 1) une couleur `#rrggbb`. */
export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.min(255, Math.round(v * f)));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
}

/* Matrice pour poser du texte sur le dessus d'un pavé. */
export const onTop = (x: number, y: number, z: number): string => {
  const [a, b] = P(x, y, z);
  return `matrix(1 0.5 -1 0.5 ${a.toFixed(1)} ${b.toFixed(1)})`;
};

interface BoxOptions {
  z?: number;
  sw?: number;
  stroke?: string;
  dash?: string | null;
}

/** Pavé de w × d × h posé en (0, 0, z). Faces : dessus clair, gauche moyen, droite sombre. */
export function box(
  g: Element,
  w: number,
  d: number,
  h: number,
  color: string,
  o: BoxOptions = {},
): void {
  const z0 = o.z ?? 0,
    t = z0 + h,
    sw = o.sw ?? 1.6;
  const common = {
    stroke: o.stroke ?? INK,
    'stroke-width': sw,
    'stroke-linejoin': 'round',
    'stroke-dasharray': o.dash ?? null,
  };
  el(
    'polygon',
    {
      points: pts([
        [0, d, z0],
        [w, d, z0],
        [w, d, t],
        [0, d, t],
      ]),
      fill: shade(color, 0.9),
      ...common,
    },
    g,
  );
  el(
    'polygon',
    {
      points: pts([
        [w, 0, z0],
        [w, d, z0],
        [w, d, t],
        [w, 0, t],
      ]),
      fill: shade(color, 0.78),
      ...common,
    },
    g,
  );
  el(
    'polygon',
    {
      points: pts([
        [0, 0, t],
        [w, 0, t],
        [w, d, t],
        [0, d, t],
      ]),
      fill: color,
      ...common,
    },
    g,
  );
}

/** Ombre douce au sol. */
export function shadow(g: Element, w: number, d: number): void {
  el(
    'polygon',
    {
      points: pts([
        [0.15, 0.35, 0],
        [w + 0.35, 0.35, 0],
        [w + 0.35, d + 0.35, 0],
        [0.15, d + 0.35, 0],
      ]),
      fill: 'rgba(29,27,24,.10)',
    },
    g,
  );
}

/* ---------- pictogrammes et plaques de nom ---------- */

/** Pictogramme droit, centré en (cx, cy) écran, sur une pastille blanche. */
function icon(
  g: Element,
  name: IconName,
  cx: number,
  cy: number,
  size: number,
  dim: boolean,
  fill: string = COL.white,
): void {
  const r = size / 2 + 3;
  el('circle', { cx, cy: cy + 1.5, r, fill: INK }, g);
  el('circle', { cx, cy, r, fill: dim ? COL.white : fill, stroke: INK, 'stroke-width': 1.4 }, g);
  const k = size / 24;
  const ig = el(
    'g',
    {
      transform: `translate(${(cx - size / 2).toFixed(1)} ${(cy - size / 2).toFixed(1)}) scale(${k.toFixed(3)})`,
      fill: 'none',
      stroke: dim ? COL.greyD : INK,
      'stroke-width': (1.9 / k).toFixed(2),
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
    },
    g,
  );
  for (const d of ICONS[name]) el('path', { d }, ig);
}

/** Plaque de nom droite, à cheval sur l'arête avant d'un objet. */
function plate(g: Element, text: string, x: number, y: number, fs: number): void {
  const w = text.length * fs * CHAR_W + 14,
    h = fs + 8;
  el(
    'rect',
    {
      x: x - w / 2,
      y: y - h / 2,
      width: w,
      height: h,
      rx: 5,
      fill: '#fff',
      stroke: INK,
      'stroke-width': 1.3,
    },
    g,
  );
  el(
    'text',
    { x, y: y + fs * 0.36, 'text-anchor': 'middle', 'font-size': fs, class: 'pill-txt' },
    g,
  ).textContent = text;
}

/** Taille du pictogramme selon la place disponible sur le dessus. */
const iconSize = (w: number, d: number): number => Math.max(12, Math.min(20, Math.min(w, d) * 14));

/* ---------- formes par type d'entité ---------- */

/** Broker : baie de serveur avec emplacements et LED. */
function drawServer(g: Element, s: ServerSpec): void {
  const col = s.down ? COL.grey : (s.color ?? COL.blue);
  shadow(g, 2, 2);
  box(g, 2, 2, 2.2, col);
  for (let k = 0; k < 3; k++) {
    const z = 0.45 + k * 0.6;
    el(
      'polyline',
      {
        points: pts([
          [0.25, 2, z],
          [1.2, 2, z],
        ]),
        stroke: INK,
        'stroke-width': 1.3,
        fill: 'none',
        'stroke-linecap': 'round',
      },
      g,
    );
    const [cx, cy] = P(1.55, 2, z + 0.05);
    el(
      'circle',
      {
        cx,
        cy,
        r: 2.6,
        class: 'led',
        fill: s.down ? COL.red : s.slow ? COL.gold : '#5fd068',
        stroke: INK,
        'stroke-width': 1,
        style: `animation-delay:${(k * 0.37).toFixed(2)}s;animation-duration:${s.slow ? 2.4 : 1.1}s`,
      },
      g,
    );
  }
  if (s.name) {
    // le nom sur une plaque droite posée sur le dessus, lisible sous tous les angles
    const [cx, cy] = P(1, 1, 2.2);
    plate(g, s.name, cx, cy, 11);
  }
}

const FOOTPRINTS: Readonly<Record<Exclude<BlockShape, 'cylinder'>, readonly Pt[]>> = {
  hexagon: [
    [0.22, 0],
    [0.78, 0],
    [1, 0.5],
    [0.78, 1],
    [0.22, 1],
    [0, 0.5],
  ],
  octagon: [
    [0.24, 0],
    [0.76, 0],
    [1, 0.24],
    [1, 0.76],
    [0.76, 1],
    [0.24, 1],
    [0, 0.76],
    [0, 0.24],
  ],
  capsule: [
    [0.29, 0],
    [0.71, 0],
    [0.86, 0.07],
    [0.96, 0.25],
    [1, 0.5],
    [0.96, 0.75],
    [0.86, 0.93],
    [0.71, 1],
    [0.29, 1],
    [0.14, 0.93],
    [0.04, 0.75],
    [0, 0.5],
    [0.04, 0.25],
    [0.14, 0.07],
  ],
};

/** Extrusion isométrique d'une empreinte convexe, dans le sens horaire. */
function prism(
  g: Element,
  profile: readonly Pt[],
  w: number,
  d: number,
  h: number,
  color: string,
): void {
  const rim = profile.map(([x, y]): Pt => [x * w, y * d]);
  const front: Pt[] = [];
  for (const [i, a] of rim.entries()) {
    const b = rim[(i + 1) % rim.length];
    if (!b) continue;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    // Les normales orientées vers la caméra satisfont dy - dx > 0.
    if (dy <= dx) continue;
    front.push(a, b);
    const light = 0.84 + ((-dx - dy) / Math.hypot(dx, dy)) * 0.06;
    el(
      'polygon',
      {
        points: pts([
          [...a, 0],
          [...b, 0],
          [...b, h],
          [...a, h],
        ]),
        fill: shade(color, light),
        stroke: shade(color, light),
        'stroke-linejoin': 'round',
      },
      g,
    );
  }
  // Le trait extérieur suit le bas du bloc, sans strier ses faces arrondies.
  const silhouette = front.sort((a, b) => a[0] - a[1] - (b[0] - b[1]));
  const first = silhouette[0];
  const last = silhouette.at(-1);
  if (first && last) {
    el(
      'polyline',
      {
        points: pts([[...first, h], ...silhouette.map((point): P3 => [...point, 0]), [...last, h]]),
        fill: 'none',
        stroke: INK,
        'stroke-width': 1.6,
        'stroke-linejoin': 'round',
      },
      g,
    );
  }
  el(
    'polygon',
    {
      points: pts(rim.map((point): P3 => [...point, h])),
      fill: color,
      stroke: INK,
      'stroke-width': 1.6,
      'stroke-linejoin': 'round',
    },
    g,
  );
}

function cylinderBody(
  g: Element,
  cx: number,
  cy: number,
  ty: number,
  rx: number,
  color: string,
): void {
  const ry = rx / 2;
  el(
    'path',
    {
      d: `M${cx - rx},${ty} L${cx - rx},${cy} A${rx},${ry} 0 0 0 ${cx + rx},${cy} L${cx + rx},${ty} Z`,
      fill: shade(color, 0.82),
      stroke: INK,
      'stroke-width': 1.6,
      'stroke-linejoin': 'round',
    },
    g,
  );
  el('ellipse', { cx, cy: ty, rx, ry, fill: color, stroke: INK, 'stroke-width': 1.6 }, g);
}

/** Bloc générique : producer, consumer, contrôleur… */
function drawBlock(g: Element, s: BlockSpec): void {
  const [w, d, h] = sizeOf(s);
  shadow(g, w, d);
  const color = s.down ? COL.grey : (s.color ?? COL.white);
  if (s.shape === 'cylinder') {
    const [cx, cy] = P(w / 2, d / 2);
    const [, ty] = P(w / 2, d / 2, h);
    cylinderBody(g, cx, cy, ty, (Math.min(w, d) * S) / Math.SQRT2, color);
  } else if (s.shape) prism(g, FOOTPRINTS[s.shape], w, d, h, color);
  else box(g, w, d, h, color);
  if (s.icon) {
    const [cx, cy] = P(w / 2, d / 2, h);
    icon(g, s.icon, cx, cy, iconSize(w, d), Boolean(s.down), s.iconFill);
    if (s.name) {
      const [px, py] = P(w, d, h * 0.45);
      plate(g, s.name, px, py + 4, Math.min(s.fs ?? 10, 10));
    }
  } else if (s.name)
    el(
      'text',
      { transform: onTop(0.3, d * 0.62, h), class: 'iso-txt', 'font-size': s.fs ?? 12 },
      g,
    ).textContent = s.name;
}

/** Plateforme au sol. */
function drawPad(g: Element, s: PadSpec): void {
  box(g, s.w, s.d, 0.12, s.color ?? COL.cream, {
    dash: s.dashed ? '6 5' : null,
    sw: 1.3,
    stroke: s.stroke ?? '#a4a4ad',
  });
}

/** Carte de texte posée dans la scène (coordonnées écran à partir du point iso x, y, z). */
function drawCard(g: Element, s: CardSpec): void {
  const ox = s.dx ?? 0,
    oy = s.dy ?? 0,
    { w, h } = s;
  el('rect', { x: ox, y: oy + 4, width: w, height: h, rx: 12, fill: INK, class: 'card-bg' }, g);
  el(
    'rect',
    {
      class: 'card-bg',
      x: ox,
      y: oy,
      width: w,
      height: h,
      rx: 12,
      fill: s.fill ?? COL.white,
      stroke: INK,
      'stroke-width': s.hl ? 2.6 : 1.8,
      'stroke-dasharray': s.dashed ? '7 5' : null,
    },
    g,
  );
  let y = oy + 22;
  if (s.title) {
    el('text', { x: ox + 14, y, class: 'card-title' }, g).textContent = s.title;
    if (s.badge)
      pill(g, ox + w - 10, y - 5, s.badge, s.badgeFill ?? COL.yellow, { anchor: 'end', fs: 10 });
    y += 17;
  }
  if (s.sub) {
    el('text', { x: ox + 14, y, class: 'card-sub' }, g).textContent = s.sub;
    y += 17;
  }
  if (s.lines)
    richLines(g, s.lines, ox + 14, y + (s.title || s.sub ? 4 : 0), s.lh ?? 16, s.fs ?? 11);
  if (s.down) pill(g, ox + w / 2, oy + h / 2, s.downText ?? 'HORS LIGNE', COL.pink, { fs: 11 });
}

/** Cylindre : base de données, registry, stockage. */
function drawCyl(g: Element, s: CylSpec): void {
  const r = s.r ?? 1,
    h = s.h ?? 1.4,
    col = s.down ? COL.grey : (s.color ?? COL.purple);
  const [cx, cy] = P(r, r, 0),
    [, ty] = P(r, r, h),
    rx = r * S * Math.SQRT2,
    ry = rx / 2;
  shadow(g, r * 2, r * 2);
  cylinderBody(g, cx, cy, ty, rx, col);
  const bands = s.bands ?? 0;
  for (let k = 1; k <= bands; k++) {
    const yy = cy - ((cy - ty) * k) / (bands + 1);
    el(
      'path',
      {
        d: `M${cx - rx},${yy} A${rx},${ry} 0 0 0 ${cx + rx},${yy}`,
        fill: 'none',
        stroke: INK,
        'stroke-width': 1.1,
        opacity: 0.6,
      },
      g,
    );
  }
  if (s.icon) {
    icon(g, s.icon, cx, ty, iconSize(r * 2, r * 2), Boolean(s.down));
    if (s.name) plate(g, s.name, cx, (ty + cy) / 2 + ry * 0.9, Math.min(s.fs ?? 10, 10));
  } else if (s.name)
    el(
      'text',
      { x: cx, y: ty + 4, 'text-anchor': 'middle', class: 'iso-txt', 'font-size': s.fs ?? 11 },
      g,
    ).textContent = s.name;
}

/** Partition : socle sur lequel se posent les messages (les cubes sont gérés par le monde). */
function drawLog(g: Element, s: LogSpec): void {
  const len = s.cells * CELL + 0.4;
  shadow(g, len, 1.1);
  box(g, len, 1.1, 0.3, s.down ? COL.grey : COL.white, { sw: 1.4 });
  for (let i = 1; i < s.cells; i++) {
    const x = 0.2 + i * CELL;
    el(
      'polyline',
      {
        points: pts([
          [x, 0.12, 0.3],
          [x, 0.98, 0.3],
        ]),
        stroke: '#d4d4d4',
        'stroke-width': 1,
        fill: 'none',
      },
      g,
    );
  }
}

/** Encombrement au sol et hauteur d'une entité, en unités de grille. */
export function sizeOf(s: Spec): Size {
  switch (s.type) {
    case 'server':
      return [2, 2, 2.2];
    case 'block':
      return [s.w ?? 2, s.d ?? 2, s.h ?? 1.1];
    case 'pad':
      return [s.w, s.d, 0.12];
    case 'card':
      return [0, 0, 0];
    case 'cyl': {
      const dia = (s.r ?? 1) * 2;
      return [dia, dia, s.h ?? 1.4];
    }
    case 'log':
      return [s.cells * CELL + 0.4, 1.1, 0.3];
  }
}

/** Dessine une entité dans son groupe SVG. */
export function drawShape(g: Element, s: Spec): void {
  switch (s.type) {
    case 'server':
      drawServer(g, s);
      break;
    case 'block':
      drawBlock(g, s);
      break;
    case 'pad':
      drawPad(g, s);
      break;
    case 'card':
      drawCard(g, s);
      break;
    case 'cyl':
      drawCyl(g, s);
      break;
    case 'log':
      drawLog(g, s);
      break;
  }
}

/** Cube de message posé sur un log. */
export function cube(
  g: Element,
  color: string,
  label: string | null,
  o: { dash?: boolean } = {},
): void {
  box(g, 0.66, 0.66, 0.55, color, { sw: o.dash ? 1.8 : 1.2, dash: o.dash ? '3 2' : null });
  if (label !== null && label !== '') {
    el(
      'text',
      {
        transform: onTop(0.1, 0.48, 0.55),
        class: 'iso-txt',
        'font-size': label.length > 2 ? 7 : 8.5,
      },
      g,
    ).textContent = label;
  }
}

/** Texte riche : une ligne est une chaîne, ou une liste de segments `[texte, couleur, gras]`. */
export function richLines(
  g: Element,
  lines: readonly RichLine[],
  x: number,
  y0: number,
  lh = 16,
  fs = 11,
): void {
  lines.forEach((ln, i) => {
    const t = el('text', { x, y: y0 + i * lh, class: 'card-line', style: `font-size:${fs}px` }, g);
    const segs = typeof ln === 'string' ? [ln] : ln;
    for (const sg of segs) {
      const [txt, color, bold] = typeof sg === 'string' ? [sg] : sg;
      el('tspan', { fill: color ?? null, 'font-weight': bold ? 800 : null }, t).textContent = txt;
    }
  });
}

export interface PillOptions {
  fs?: number;
  anchor?: 'start' | 'middle' | 'end';
  icon?: string | null;
}

/** Pastille d'étiquette en coordonnées écran ; renvoie sa largeur. */
export function pill(
  g: Element,
  x: number,
  y: number,
  text: string,
  fill = '#fff',
  o: PillOptions = {},
): number {
  const fs = o.fs ?? 11.5,
    w = text.length * fs * CHAR_W + (o.icon ? 18 : 0) + 16,
    h = fs + 11;
  const x0 = o.anchor === 'start' ? x : o.anchor === 'end' ? x - w : x - w / 2;
  el('rect', { x: x0, y: y - h / 2 + 2.5, width: w, height: h, rx: h / 2, fill: INK }, g);
  el(
    'rect',
    { x: x0, y: y - h / 2, width: w, height: h, rx: h / 2, fill, stroke: INK, 'stroke-width': 1.5 },
    g,
  );
  el(
    'text',
    {
      x: x0 + w / 2 + (o.icon ? 8 : 0),
      y: y + fs * 0.36,
      'text-anchor': 'middle',
      'font-size': fs,
      class: 'pill-txt',
    },
    g,
  ).textContent = text;
  if (o.icon)
    el('circle', { cx: x0 + 13, cy: y, r: 4, fill: o.icon, stroke: INK, 'stroke-width': 1.2 }, g);
  return w;
}
