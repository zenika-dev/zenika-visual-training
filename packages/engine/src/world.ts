/*
 * Le « monde » : une scène SVG isométrique animée avec GSAP.
 * - scene(entités, liens) : diff par id, apparition / disparition / déplacement animés
 * - logs de partition : cubes de messages, high watermark, curseurs de lecture, segments
 * - cartes (texte, code, octets) posées dans la scène
 * - paquets qui suivent les liens ou volent d'un point à un autre, explosions de réussite ou d'échec
 * - caméra qui se recadre à chaque étape
 * Tout le temps simulé passe par GSAP : pause et vitesse sont globales.
 */
import gsap from 'gsap';
import { reactive } from 'vue';
import { P, CELL, COL, INK, el, sizeOf, drawShape, cube, pill } from './iso';
import type {
  PacketStyle,
  CardSpec,
  Control,
  Cursor,
  FlyOptions,
  Legend,
  LinkSpec,
  LogSpec,
  Metric,
  MetricValue,
  NewRec,
  PacketOptions,
  Port,
  Pt,
  Rec,
  RunOptions,
  SendOptions,
  Side,
  Size,
  Spec,
  SpecPatch,
  Target,
  Tone,
  TravelOptions,
  WatchItem,
  WorldUi,
} from './types';

/** Tâche différée, annulable avec `kill()`. */
export type Timer = gsap.core.Tween;
/** Tâche répétée, arrêtable. */
export interface Loop {
  dead: boolean;
  kill(): void;
}
interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Ent {
  s: Spec;
  pos: { x: number; y: number; z: number; o: number; hop: number };
  g: SVGGElement;
  lg: SVGGElement;
  body: SVGGElement;
  extra: SVGGElement;
  lgi: SVGGElement | null;
  /** Taille réelle d'une carte après ajustement au texte. */
  real: { w: number; h: number } | null;
  segG: SVGGElement | null;
  curG: SVGGElement | null;
}
interface CubeView {
  g: SVGGElement;
  caption: SVGGElement;
  inner: SVGGElement | null;
  pos: { x: number; z: number; o: number };
  key: string | null;
}
interface Flag {
  g: SVGGElement;
  x: number;
}
interface LogData {
  recs: Rec[];
  next: number;
  hw: number | null;
  cursors: Record<string, Cursor>;
  cubes: Map<number, CubeView>;
  flag: Flag | null;
  flagColor?: string;
  flagText?: string;
}
interface LinkView {
  s: LinkSpec;
  path: SVGPathElement;
  lg: SVGGElement;
}
interface SceneOptions {
  fit?: boolean;
  focus?: readonly string[] | null;
}
export interface FlashOptions {
  ms?: number;
  dy?: number;
}

const LAYERS = ['floor', 'pads', 'links', 'packets', 'ents', 'cards', 'labels', 'fx'] as const;
type Layer = (typeof LAYERS)[number];
type PacketLook = 'dot' | 'pulse' | 'tag' | 'drone';

const sameSpec = (a: Spec, b: Spec): boolean => JSON.stringify(a) === JSON.stringify(b);
const isPt = (t: Target): t is Pt => Array.isArray(t);
const overlap = (a: Rect, b: Rect, gap: number): boolean =>
  a.x0 < b.x1 + gap && b.x0 < a.x1 + gap && a.y0 < b.y1 + gap && b.y0 < a.y1 + gap;
const bboxOf = (g: SVGGraphicsElement): DOMRect | null => {
  try {
    return g.getBBox();
  } catch {
    return null;
  } // élément pas encore rendu
};

export class World {
  readonly ui: WorldUi;
  /** Style des requêtes de `fly` ; fixé par la formation. */
  packetStyle: PacketStyle = 'classic';
  private readonly svg: SVGSVGElement;
  private readonly L: Record<Layer, SVGGElement>;
  private readonly ents = new Map<string, Ent>();
  private readonly links = new Map<string, LinkView>();
  private readonly logs = new Map<string, LogData>();
  private readonly tasks = new Set<Timer>();
  private readonly tweens = new Set<gsap.core.Tween>();
  private readonly cleanups = new Set<() => void>();
  private readonly cam: Box = { x: -500, y: -320, w: 1000, h: 640 };
  private readonly ro: ResizeObserver;
  private readonly flashes = new Map<() => void, gsap.core.Timeline>();
  private zoomLevel = 1;
  private manualCamera = false;
  /** Recadrage différé : on attend la fin d'un redimensionnement (barre latérale qui s'anime). */
  private fitTimer: ReturnType<typeof setTimeout> | null = null;
  private sized = false;
  private focus: readonly string[] | null = null;
  private declutterQueued = false;
  private labelRects: Rect[] = [];

  constructor(svg: SVGSVGElement) {
    this.svg = svg;
    const layers: Partial<Record<Layer, SVGGElement>> = {};
    for (const n of LAYERS) layers[n] = el('g', { class: 'L-' + n }, svg);
    this.L = layers as Record<Layer, SVGGElement>;
    this.ui = reactive<WorldUi>({ metrics: [], controls: [], legend: null, tick: 0 });
    this.drawFloor();
    this.applyCam();
    this.ro = new ResizeObserver(() => {
      this.onResize();
    });
    this.ro.observe(svg);
  }

  destroy(): void {
    this.reset();
    this.ro.disconnect();
    if (this.fitTimer !== null) clearTimeout(this.fitTimer);
  }

  /**
   * Premier dimensionnement : cadrage immédiat. Ensuite, pendant qu'une barre latérale s'anime,
   * le viewBox garde la scène stable et un seul recadrage en douceur suit la fin du mouvement.
   */
  private onResize(): void {
    if (!this.sized) {
      this.sized = true;
      this.fit(true);
      return;
    }
    if (this.fitTimer !== null) clearTimeout(this.fitTimer);
    this.fitTimer = setTimeout(() => {
      this.fitTimer = null;
      this.fit(false, 0.45);
    }, 60);
  }

  /* ---------- temps ---------- */
  after(ms: number, fn: () => void): Timer {
    const t = gsap.delayedCall(ms / 1000, () => {
      this.tasks.delete(t);
      fn();
    });
    this.tasks.add(t);
    return t;
  }
  /** Répète `fn` toutes les `ms` millisecondes (ou selon une fonction), la première fois après `first`. */
  every(
    ms: number | (() => number),
    fn: () => void,
    first: number = typeof ms === 'number' ? ms : ms(),
  ): Loop {
    let timer: Timer | null = null;
    const h: Loop = {
      dead: false,
      kill() {
        this.dead = true;
        timer?.kill();
      },
    };
    // `fn` peut tuer la boucle : on relit l'état via une fonction pour ne pas figer le rétrécissement de type.
    const alive = (): boolean => !h.dead;
    const loop = (): void => {
      if (!alive()) return;
      fn();
      if (alive()) timer = this.after(typeof ms === 'function' ? ms() : ms, loop);
    };
    timer = this.after(first, loop);
    return h;
  }
  tween(target: object, vars: gsap.TweenVars): gsap.core.Tween {
    const onComplete = vars.onComplete;
    const t: gsap.core.Tween = gsap.to(target, {
      ...vars,
      onComplete: () => {
        this.tweens.delete(t);
        onComplete?.();
      },
    });
    this.tweens.add(t);
    return t;
  }
  /** Temps simulé, en millisecondes (s'arrête pendant la pause). */
  now(): number {
    return gsap.globalTimeline.time() * 1000;
  }
  setPaused(p: boolean): void {
    gsap.globalTimeline.paused(p);
    this.svg.classList.toggle('paused', p);
  }
  setSpeed(k: number): void {
    gsap.globalTimeline.timeScale(k);
  }

  /** Libère une ressource de l'étape au prochain reset, y compris à la destruction. */
  onReset(cleanup: () => void): void {
    this.cleanups.add(cleanup);
  }

  /** Entités que la scène rend cliquables, et ce qu'un clic déclenche. */
  private picks: { ids: ReadonlySet<string>; fn: (id: string) => void } | null = null;
  /** Rend ces entités cliquables : un clic appelle `fn` avec leur id (au lieu d'ouvrir leur fiche). */
  onPick(ids: readonly string[], fn: (id: string) => void): void {
    this.picks = { ids: new Set(ids), fn };
    for (const e of this.ents.values()) this.render(e);
  }
  /** Transmet un clic sur une entité ; renvoie vrai si la scène l'a pris en charge. */
  pick(id: string): boolean {
    if (!this.picks?.ids.has(id)) return false;
    this.picks.fn(id);
    this.refresh();
    return true;
  }

  /** Arrête la simulation de l'étape en cours (les entités restent, pour être animées vers l'étape suivante). */
  reset(): void {
    for (const t of this.tasks) t.kill();
    for (const t of this.tweens) t.kill();
    this.tasks.clear();
    this.tweens.clear();
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.clear();
    if (this.picks) {
      this.picks = null;
      for (const e of this.ents.values()) this.render(e);
    }
    this.L.packets.replaceChildren();
    for (const animation of this.flashes.values()) animation.kill();
    this.flashes.clear();
    this.L.fx.replaceChildren();
    for (const [id, d] of this.logs) {
      d.recs = [];
      d.next = 0;
      d.hw = null;
      d.cursors = {};
      this.drawLog(id, true);
    }
    this.ui.metrics = [];
    this.ui.controls = [];
    this.ui.legend = null;
  }

  /* ---------- interface ---------- */
  metrics(list: readonly { key: string; label: string }[]): void {
    this.ui.metrics = list.map((m): Metric => ({ tone: '', value: '', ...m }));
  }
  metric(key: string, value: MetricValue, tone?: Tone): void {
    const m = this.ui.metrics.find((x) => x.key === key);
    if (!m) return;
    m.value = value;
    if (tone !== undefined) m.tone = tone;
  }
  /** Indicateurs rafraîchis en continu. */
  watch(items: readonly WatchItem[], ms = 250): void {
    this.metrics(items.map(([key, label]) => ({ key, label })));
    this.every(
      ms,
      () => {
        for (const [key, , read] of items) {
          const r = read();
          if (typeof r === 'string' || typeof r === 'number') this.metric(key, r, '');
          else this.metric(key, r[0], r[1]);
        }
        this.refresh();
      },
      0,
    );
  }
  controls(list: Control[]): void {
    this.ui.controls = list;
  }
  legend(list: Legend): void {
    this.ui.legend = list;
  }
  refresh(): void {
    this.ui.tick++;
  }

  /* ---------- sol ---------- */
  private drawFloor(): void {
    const g = this.L.floor;
    for (let i = -40; i <= 50; i++) {
      const a = P(i, -40),
        b = P(i, 50),
        c = P(-40, i),
        d = P(50, i);
      el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'grid' }, g);
      el('line', { x1: c[0], y1: c[1], x2: d[0], y2: d[1], class: 'grid' }, g);
    }
  }

  /* ---------- entités ---------- */
  size(s: Spec): Size {
    return sizeOf(s);
  }
  /** Pose la scène : les entités absentes disparaissent, les nouvelles apparaissent, les autres se déplacent. */
  scene(
    list: readonly (Spec | null | false | undefined)[],
    links: readonly (LinkSpec | null | false | undefined)[] = [],
    o: SceneOptions = {},
  ): void {
    const specs = list.filter((s): s is Spec => Boolean(s));
    const ids = new Set(specs.map((s) => s.id));
    for (const id of this.ents.keys()) if (!ids.has(id)) this.removeEnt(id);
    for (const s of specs) this.upsert(s);
    const order = specs
      .filter((s) => s.type !== 'pad' && s.type !== 'card')
      .map((s) => {
        const [w, d] = this.size(s);
        return [s.id, s.x + w / 2 + s.y + d / 2 + (s.z ?? 0) * 0.1 + (s.depth ?? 0)] as const;
      })
      .sort((a, b) => a[1] - b[1]);
    for (const [id] of order) {
      const e = this.ents.get(id);
      if (e) this.L.ents.appendChild(e.g);
    }

    const lspecs = links.filter((l): l is LinkSpec => Boolean(l));
    const lids = new Set(lspecs.map((l) => l.id));
    for (const [id, L] of this.links)
      if (!lids.has(id)) {
        this.links.delete(id);
        gsap.to([L.path, L.lg], {
          opacity: 0,
          duration: 0.3,
          onComplete: () => {
            L.path.remove();
            L.lg.remove();
          },
        });
      }
    for (const l of lspecs) this.upsertLink(l);
    if (o.fit !== false) {
      this.focus = o.focus ?? null;
      this.fit(false);
    }
  }

  private upsert(spec: Spec): Ent {
    const s: Spec = { z: 0, ...spec };
    const z = s.z ?? 0;
    const e = this.ents.get(s.id);
    if (!e) {
      const layer = s.type === 'pad' ? this.L.pads : s.type === 'card' ? this.L.cards : this.L.ents;
      const g = el('g', { class: 'ent' }, layer);
      const n: Ent = {
        s,
        pos: { x: s.x, y: s.y, z, o: 0, hop: 0 },
        g,
        lg: el('g', { class: 'lbl' }, this.L.labels),
        body: el('g', {}, g),
        extra: el('g', {}, g),
        lgi: null,
        real: null,
        segG: null,
        curG: null,
      };
      this.ents.set(s.id, n);
      if (s.type === 'log' && !this.logs.has(s.id))
        this.logs.set(s.id, {
          recs: [],
          next: 0,
          hw: null,
          cursors: {},
          cubes: new Map(),
          flag: null,
        });
      this.render(n);
      // apparition : l'entité tombe en place avec un léger rebond
      n.pos.z = z + (s.type === 'card' ? 0.6 : 1.6);
      this.place(n);
      gsap.to(n.pos, {
        z,
        o: 1,
        duration: 0.75,
        ease: 'back.out(1.6)',
        delay: s.delay ?? 0,
        onUpdate: () => {
          this.place(n);
        },
      });
      if (s.type !== 'card')
        this.after((s.delay ?? 0) * 1000 + 350, () => {
          this.spot(s);
        });
      return n;
    }
    if (sameSpec(e.s, s)) return e;
    const moved = e.s.x !== s.x || e.s.y !== s.y || e.s.z !== s.z;
    e.s = s;
    this.render(e);
    if (moved)
      gsap.to(e.pos, {
        x: s.x,
        y: s.y,
        z,
        o: 1,
        duration: 0.9,
        ease: 'power3.inOut',
        onUpdate: () => {
          this.place(e);
        },
      });
    if (s.type === 'log') this.drawLog(s.id, true);
    return e;
  }
  /** Associe une fiche explicative à une entité ; par défaut, la clé `info` de sa spec. */
  private infoOf: (s: Spec) => string | null = (s) => s.info ?? null;
  /** L'application fournit sa règle (glossaire de la formation). Les entités déjà dessinées suivent. */
  setInfoResolver(resolve: (s: Spec) => string | null): void {
    this.infoOf = resolve;
    for (const e of this.ents.values()) this.render(e);
  }
  /** Modifie une entité existante (sans effet si elle n'existe pas). */
  set(id: string, patch: SpecPatch): void {
    const e = this.ents.get(id);
    if (!e) return;
    this.upsert({ ...e.s, ...patch });
  }
  get(id: string): Spec | undefined {
    return this.ents.get(id)?.s;
  }
  has(id: string): boolean {
    return this.ents.has(id);
  }
  add(spec: Spec): void {
    this.upsert(spec);
  }
  remove(id: string): void {
    this.removeEnt(id);
  }

  private removeEnt(id: string): void {
    const e = this.ents.get(id);
    if (!e) return;
    this.ents.delete(id);
    this.logs.delete(id);
    gsap.to(e.pos, {
      z: e.pos.z - 0.6,
      o: 0,
      duration: 0.4,
      ease: 'power2.in',
      onUpdate: () => {
        this.place(e);
      },
      onComplete: () => {
        e.g.remove();
        e.lg.remove();
      },
    });
  }

  private place(e: Ent): void {
    const [x, y] = P(e.pos.x, e.pos.y, e.pos.z + e.pos.hop);
    const tr = `translate(${x.toFixed(1)} ${y.toFixed(1)})`;
    e.g.setAttribute('transform', tr);
    e.lg.setAttribute('transform', tr);
    const o = String(e.pos.o * (e.s.dim ? 0.35 : 1));
    e.g.style.opacity = o;
    e.lg.style.opacity = o;
  }
  /** Petit saut d'activité. */
  pulse(id: string): void {
    const e = this.ents.get(id);
    if (!e || e.s.type === 'pad') return;
    gsap.killTweensOf(e.pos, 'hop');
    gsap.fromTo(
      e.pos,
      { hop: 0 },
      {
        hop: e.s.type === 'card' ? 0.12 : 0.22,
        duration: 0.14,
        yoyo: true,
        repeat: 1,
        ease: 'power2.out',
        onUpdate: () => {
          this.place(e);
        },
      },
    );
  }

  private render(e: Ent): void {
    const s = e.s;
    e.body.replaceChildren();
    drawShape(e.body, s);
    e.g.classList.toggle('down', Boolean(s.down));
    // élément cliquable : la forme et son étiquette ouvrent la même fiche
    const info = this.infoOf(s);
    const pickable = this.picks?.ids.has(s.id) ?? false;
    for (const node of [e.g, e.lg]) {
      if (info) node.dataset['info'] = info;
      else delete node.dataset['info'];
      if (pickable) node.dataset['pick'] = s.id;
      else delete node.dataset['pick'];
    }
    e.lg.replaceChildren();
    const lgi = el('g', {}, e.lg);
    e.lgi = lgi;
    this.queueDeclutter();
    if (s.type === 'card') {
      this.fitCard(e, s);
      this.place(e);
      return;
    }
    const [w, d, h] = this.size(s);
    if (s.label) {
      let [x, y] = P(w / 2, d / 2, h),
        anchor: 'start' | 'middle' | 'end' = 'middle';
      if (s.type === 'log' && s.labelAt === 'end') {
        [x, y] = P(w, d / 2, h);
        x += 12;
        y += 2;
        anchor = 'start';
      } else if (s.type === 'log') {
        [x, y] = P(0, d / 2, h);
        x -= 10;
        y += 2;
        anchor = 'end';
      } else if (s.labelAt === 'right') {
        [x, y] = P(w, d / 2, h * 0.6);
        x += 16;
        anchor = 'start';
      } else if (s.labelAt === 'left') {
        [x, y] = P(0, d / 2, h * 0.6);
        x -= 16;
        anchor = 'end';
      } else if (s.labelAt === 'back') {
        [x, y] = P(0, 0, h);
        y -= 16;
      } else if (s.labelAt === 'front') {
        [x, y] = P(w, d, h);
        y += 20;
      } else y -= 26;
      const text = s.badge ? `${s.label} · ${s.badge}` : s.label;
      pill(lgi, x, y, text, s.badge ? (s.badgeFill ?? COL.yellow) : (s.labelFill ?? '#fff'), {
        anchor,
        icon: s.dot ?? null,
        fs: s.type === 'log' ? 10.5 : 11.5,
      });
    }
    if (s.note) {
      const [x, y] = P(w, d / 2, h);
      pill(lgi, x + 12, y + 4, s.note, s.noteFill ?? '#fff', { anchor: 'start', fs: 10 });
    }
    this.place(e);
  }

  /* ---------- étiquettes : on écarte celles qui se chevauchent ---------- */
  private queueDeclutter(): void {
    if (this.declutterQueued) return;
    this.declutterQueued = true;
    queueMicrotask(() => {
      this.declutterQueued = false;
      this.declutter();
    });
  }
  private declutter(): void {
    const items: (Rect & { lgi: SVGGElement })[] = [],
      fixed: Rect[] = [];
    for (const e of this.ents.values()) {
      if (e.s.type === 'card') {
        const r = this.cardRect(e.s);
        fixed.push({ x0: r.x, y0: r.y, x1: r.x + r.w, y1: r.y + r.h });
        continue;
      }
      const lgi = e.lgi;
      if (!lgi?.firstChild) continue;
      lgi.removeAttribute('transform');
      const b = bboxOf(lgi);
      if (!b?.width) continue;
      const [ox, oy] = P(e.s.x, e.s.y, e.s.z ?? 0);
      items.push({
        lgi,
        x0: ox + b.x,
        y0: oy + b.y,
        x1: ox + b.x + b.width,
        y1: oy + b.y + b.height,
      });
    }
    // du bas vers le haut : une étiquette gênée remonte au-dessus de celle qui la gêne
    items.sort((a, b) => b.y0 - a.y0);
    const placed = [...fixed],
      gap = 3;
    for (const it of items) {
      let dy = 0;
      for (let k = 0; k < 12; k++) {
        const r = { x0: it.x0, x1: it.x1, y0: it.y0 + dy, y1: it.y1 + dy };
        const o = placed.find((p) => overlap(r, p, gap));
        if (!o) break;
        dy -= r.y1 - o.y0 + gap;
      }
      if (dy) it.lgi.setAttribute('transform', `translate(0 ${dy.toFixed(1)})`);
      placed.push({ x0: it.x0, x1: it.x1, y0: it.y0 + dy, y1: it.y1 + dy });
    }
    this.labelRects = placed;
  }
  /** Décalage vertical pour qu'un rectangle (coordonnées écran) ne recouvre aucune étiquette. */
  private freeDy(r: Rect, dir: -1 | 1): number {
    const gap = 4;
    let dy = 0;
    for (let k = 0; k < 10; k++) {
      const q = { x0: r.x0, x1: r.x1, y0: r.y0 + dy, y1: r.y1 + dy };
      const o = this.labelRects.find((p) => overlap(q, p, gap));
      if (!o) return dy;
      dy += dir < 0 ? -(q.y1 - o.y0 + gap) : o.y1 - q.y0 + gap;
    }
    return dy;
  }

  /** Point d'ancrage au sol d'une entité, en coordonnées de grille. */
  private port(id: string, at: Port = 'c'): Pt | null {
    const e = this.ents.get(id);
    if (!e) return null;
    const s = e.s,
      [w, d] = this.size(s);
    if (typeof at !== 'string') return [s.x + at[0], s.y + at[1]];
    switch (at) {
      case 'e':
        return [s.x + w, s.y + d / 2];
      case 's':
        return [s.x, s.y + d / 2];
      case 'n':
        return [s.x + w / 2, s.y];
      case 'f':
        return [s.x + w / 2, s.y + d];
      case 'c':
        return [s.x + w / 2, s.y + d / 2];
    }
  }

  /* ---------- liens ---------- */
  private pathFor(l: Pick<LinkSpec, 'from' | 'to' | 'fromAt' | 'toAt' | 'via'>): string | null {
    const a = this.port(l.from, l.fromAt),
      b = this.port(l.to, l.toAt);
    if (!a || !b) return null;
    const corner: Pt | null =
      l.via === 'yx' ? [a[0], b[1]] : l.via === 'direct' ? null : [b[0], a[1]];
    const z = 0.06,
      pa = P(a[0], a[1], z),
      pb = P(b[0], b[1], z);
    if (
      !corner ||
      (corner[0] === a[0] && corner[1] === a[1]) ||
      (corner[0] === b[0] && corner[1] === b[1])
    )
      return `M${pa.join(',')} L${pb.join(',')}`;
    const pc = P(corner[0], corner[1], z),
      r = 16;
    const toward = (p: Pt, q: Pt): string => {
      const dx = q[0] - p[0],
        dy = q[1] - p[1],
        n = Math.hypot(dx, dy) || 1,
        k = Math.min(r, n / 2) / n;
      return `${p[0] + dx * k},${p[1] + dy * k}`;
    };
    return `M${pa.join(',')} L${toward(pc, pa)} Q${pc.join(',')} ${toward(pc, pb)} L${pb.join(',')}`;
  }
  private upsertLink(l: LinkSpec): void {
    const d = this.pathFor(l);
    if (!d) return;
    let L = this.links.get(l.id);
    if (!L) {
      const path = el('path', { class: 'link' }, this.L.links);
      L = { s: l, path, lg: el('g', {}, this.L.labels) };
      this.links.set(l.id, L);
      path.style.opacity = '0';
      gsap.to(path, { opacity: 1, duration: 0.5, delay: 0.35 });
    }
    L.s = l;
    L.path.setAttribute('d', d);
    L.path.setAttribute(
      'class',
      'link' +
        (l.flow ? ' flow' : '') +
        (l.hidden ? ' hidden' : '') +
        (l.cut ? ' cut' : '') +
        (l.thick ? ' thick' : ''),
    );
    L.path.style.stroke = l.color ?? '';
    L.lg.replaceChildren();
    if (l.label && !l.hidden) {
      const m = L.path.getPointAtLength(L.path.getTotalLength() * (l.labelAt ?? 0.5));
      pill(L.lg, m.x, m.y, l.label, l.labelFill ?? '#fff', { fs: 10 });
    }
  }
  /** Modifie un lien existant. */
  link(id: string, patch: Partial<Omit<LinkSpec, 'id'>>): void {
    const L = this.links.get(id);
    if (L) this.upsertLink({ ...L.s, ...patch });
  }

  /* ---------- paquets ---------- */
  /* dot : bille ; pulse : impulsion le long du trajet ; tag : pastille de texte. */
  private packet(o: PacketOptions): SVGGElement {
    const g = el('g', { class: 'pkt' }, o.top ? this.L.fx : this.L.packets);
    if (o.kind === 'req')
      el('circle', { r: 4.2, fill: o.color ?? '#fff', stroke: INK, 'stroke-width': 1.5 }, g);
    else if (o.kind === 'ack')
      el(
        'rect',
        {
          x: -4.5,
          y: -4.5,
          width: 9,
          height: 9,
          rx: 2,
          transform: 'rotate(45)',
          fill: o.color ?? COL.green,
          stroke: INK,
          'stroke-width': 1.5,
        },
        g,
      );
    else if (o.kind === 'batch')
      el(
        'rect',
        {
          x: -9,
          y: -7,
          width: 18,
          height: 14,
          rx: 3,
          fill: o.color ?? COL.purple,
          stroke: INK,
          'stroke-width': 1.5,
        },
        g,
      );
    else
      el(
        'circle',
        { r: o.r ?? 6, fill: o.color ?? COL.orange, stroke: INK, 'stroke-width': 1.5 },
        g,
      );
    if (o.text)
      pill(g, 0, o.kind === 'batch' ? -19 : -15, o.text, o.textFill ?? '#fff', { fs: o.fs ?? 9.5 });
    return g;
  }
  /** Paquet le long d'un lien déclaré. */
  send(linkId: string, o: SendOptions = {}): gsap.core.Tween | null {
    const L = this.links.get(linkId);
    if (!L) {
      o.onDrop?.();
      return null;
    }
    const path = L.path,
      len = path.getTotalLength();
    const look = this.lookOf(o);
    return this.travel((t) => path.getPointAtLength((o.back ? 1 - t : t) * len), len, {
      ...o,
      ...(look ? { look, top: true } : {}),
    });
  }
  /** Rendu d'un paquet selon le style de la formation ; `null` pour la bille en arc classique. */
  private lookOf(o: PacketOptions): PacketLook | null {
    if (o.kind === 'drone') return 'drone';
    const signal = o.kind === 'req' || o.kind === 'ack';
    if (this.packetStyle === 'classic' || o.kind === 'batch') return null;
    if (this.packetStyle === 'requests' && !signal) return null;
    return signal ? (o.text ? 'tag' : 'pulse') : 'dot';
  }
  /**
   * D'une entité à une autre, en vol (arc à l'écran) : pratique entre cartes et blocs.
   * En style `signal`, requêtes et acks deviennent une impulsion (ou une pastille s'il y a un texte)
   * qui suit le câble dessiné entre les deux entités, ou la ligne droite à défaut.
   */
  fly(from: Target, to: Target, o: FlyOptions = {}): gsap.core.Tween | null {
    const a = this.anchorOf(from, o.fromAt),
      b = this.anchorOf(to, o.toAt);
    if (!a || !b) {
      o.onDrop?.();
      return null;
    }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const look = this.lookOf(o);
    if (look) {
      const wire =
        typeof from === 'string' && typeof to === 'string' ? this.wireBetween(from, to) : null;
      if (wire) return this.travel(wire.pt, wire.len, { top: true, ...o, look, end: b });
      return this.travel(
        (t) => ({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t }),
        len,
        { top: true, ...o, look },
      );
    }
    const lift = o.lift ?? Math.min(70, len * 0.22);
    return this.travel(
      (t) => ({
        x: a[0] + (b[0] - a[0]) * t,
        y: a[1] + (b[1] - a[1]) * t - Math.sin(Math.PI * t) * lift,
      }),
      len,
      { top: true, ...o },
    );
  }
  /** Le câble dessiné entre deux entités, dans un sens ou dans l'autre. */
  private wireBetween(
    from: string,
    to: string,
  ): { pt: (t: number) => { x: number; y: number }; len: number } | null {
    for (const L of this.links.values()) {
      const fwd = L.s.from === from && L.s.to === to,
        rev = L.s.from === to && L.s.to === from;
      if (!fwd && !rev) continue;
      const path = L.path,
        len = path.getTotalLength();
      if (!len) return null;
      return { pt: (t) => path.getPointAtLength((rev ? 1 - t : t) * len), len };
    }
    return null;
  }
  /** Au sol, d'une entité à une autre, sans lien dessiné. */
  run(from: string, to: string, o: RunOptions = {}): gsap.core.Tween | null {
    const l: Pick<LinkSpec, 'from' | 'to' | 'fromAt' | 'toAt' | 'via'> = { from, to };
    if (o.fromAt) l.fromAt = o.fromAt;
    if (o.toAt) l.toAt = o.toAt;
    if (o.via) l.via = o.via;
    const d = this.pathFor(l);
    if (!d) {
      o.onDrop?.();
      return null;
    }
    const path = el('path', { d, fill: 'none' }, this.svg);
    const len = path.getTotalLength(),
      samples: Pt[] = [];
    for (let i = 0; i <= 40; i++) {
      const p = path.getPointAtLength((len * i) / 40);
      samples.push([p.x, p.y]);
    }
    path.remove();
    return this.travel(
      (t) => {
        const f = t * 40,
          i = Math.min(39, Math.floor(f)),
          k = f - i;
        const [ax, ay] = samples[i] ?? [0, 0],
          [bx, by] = samples[i + 1] ?? [ax, ay];
        return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k };
      },
      len,
      o,
    );
  }
  private travel(
    pt: (t: number) => { x: number; y: number },
    len: number,
    o: TravelOptions & { look?: PacketLook; end?: Pt },
  ): gsap.core.Tween {
    const look = o.look ?? 'dot';
    const g =
      look === 'pulse'
        ? el('g', { class: 'pkt pulse' }, o.top ? this.L.fx : this.L.packets)
        : look === 'tag'
          ? this.tag(o)
          : look === 'drone'
            ? el('g', { class: 'pkt drone' }, this.L.fx)
            : this.packet(o);
    const st = { t: 0 };
    let put: () => void;
    if (look === 'drone') put = this.drone(g, pt, o, st);
    else if (look === 'pulse') {
      const color = o.color ?? '#fff';
      const strokes = [
        el('path', { fill: 'none', stroke: INK, 'stroke-width': 8, 'stroke-linecap': 'round' }, g),
        el(
          'path',
          { fill: 'none', stroke: color, 'stroke-width': 5, 'stroke-linecap': 'round' },
          g,
        ),
        el(
          'path',
          {
            fill: 'none',
            stroke: '#fff',
            'stroke-width': 1.6,
            'stroke-linecap': 'round',
            opacity: 0.85,
          },
          g,
        ),
      ];
      const head = el('circle', { r: 3.2, fill: '#fff', stroke: INK, 'stroke-width': 1.3 }, g);
      const tail = Math.min(0.5, 42 / Math.max(len, 1));
      put = (): void => {
        const pts: string[] = [];
        for (let k = 0; k <= 8; k++) {
          const p = pt(Math.max(0, st.t - (tail * (8 - k)) / 8));
          pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        }
        const d = 'M' + pts.join(' L');
        for (const s of strokes) s.setAttribute('d', d);
        const h = pt(st.t);
        head.setAttribute('cx', h.x.toFixed(1));
        head.setAttribute('cy', h.y.toFixed(1));
      };
    } else
      put = (): void => {
        const p = pt(st.t);
        g.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
      };
    put();
    const end = o.failAt ?? 1;
    return this.tween(st, {
      t: end,
      duration: (o.dur ?? Math.max(0.45, len / 170)) * end,
      ease: o.failAt ? 'power1.in' : (o.ease ?? 'power1.inOut'),
      onUpdate: put,
      onComplete: () => {
        g.remove();
        const p = pt(st.t);
        if (o.failAt) {
          this.burst([p.x, p.y], 'fail');
          o.onFail?.();
          return;
        }
        if (o.pop !== false) this.burst(o.end ?? [p.x, p.y], 'ok', o.color);
        else if (look !== 'dot') this.ripple(o.end ?? [p.x, p.y], o.color ?? INK);
        o.onArrive?.();
      },
    });
  }
  /**
   * Drone de livraison : il décolle du départ, survole le trajet en portant une caisse
   * de la couleur du paquet, puis se pose. Son ombre reste au sol, sur le trajet.
   */
  private drone(
    g: SVGGElement,
    pt: (t: number) => { x: number; y: number },
    o: PacketOptions,
    st: { t: number },
  ): () => void {
    const ALT = 22;
    const shadow = el('ellipse', { rx: 9, ry: 3.2, fill: INK, opacity: 0.22 }, g);
    const craft = el('g', {}, g);
    const tilt = el('g', {}, craft);
    // caisse suspendue sous le corps
    el('line', { x1: 0, y1: 1, x2: 0, y2: 5, stroke: INK, 'stroke-width': 1.3 }, tilt);
    el(
      'rect',
      {
        x: -5,
        y: 4,
        width: 10,
        height: 8,
        rx: 1.5,
        fill: o.color ?? COL.orange,
        stroke: INK,
        'stroke-width': 1.4,
      },
      tilt,
    );
    el(
      'line',
      { x1: -5, y1: 8, x2: 5, y2: 8, stroke: INK, 'stroke-width': 0.9, opacity: 0.5 },
      tilt,
    );
    // bras et rotors
    el('line', { x1: -11, y1: -4, x2: 11, y2: -4, stroke: INK, 'stroke-width': 1.6 }, tilt);
    const rotors = [-11, 11].map((x) =>
      el(
        'ellipse',
        {
          cx: x,
          cy: -6,
          rx: 6,
          ry: 1.6,
          fill: '#fff',
          stroke: INK,
          'stroke-width': 1.1,
          opacity: 0.9,
        },
        tilt,
      ),
    );
    // corps et voyant
    el(
      'rect',
      {
        x: -7,
        y: -7,
        width: 14,
        height: 9,
        rx: 4,
        fill: COL.grey,
        stroke: INK,
        'stroke-width': 1.5,
      },
      tilt,
    );
    el('circle', { cx: 3, cy: -3, r: 1.7, fill: COL.gold, stroke: INK, 'stroke-width': 0.8 }, tilt);
    if (o.text) pill(craft, 0, -20, o.text, o.textFill ?? '#fff', { fs: o.fs ?? 9.5 });
    const ramp = 0.18;
    return (): void => {
      const t = Math.min(1, Math.max(0, st.t));
      const p = pt(t);
      const ahead = pt(Math.min(1, t + 0.02)),
        behind = pt(Math.max(0, t - 0.02));
      const k = Math.min(1, t / ramp, (1 - t) / ramp);
      const lift = ALT * k * k * (3 - 2 * k);
      const bob = Math.sin(t * 40) * 1.2 * k;
      const dir = Math.sign(ahead.x - behind.x);
      shadow.setAttribute('cx', p.x.toFixed(1));
      shadow.setAttribute('cy', p.y.toFixed(1));
      shadow.setAttribute('opacity', (0.12 + 0.12 * (1 - k)).toFixed(2));
      craft.setAttribute(
        'transform',
        `translate(${p.x.toFixed(1)} ${(p.y - lift - bob).toFixed(1)})`,
      );
      tilt.setAttribute('transform', `rotate(${(dir * 9 * k).toFixed(1)})`);
      const spin = Math.abs(Math.cos(t * 90));
      for (const r of rotors) r.setAttribute('rx', (2 + 4 * spin).toFixed(1));
    };
  }
  /** Pastille voyageuse : le texte est le paquet, la couleur en pastille à gauche. */
  private tag(o: PacketOptions): SVGGElement {
    const g = el('g', { class: 'pkt tag' }, o.top ? this.L.fx : this.L.packets);
    pill(g, 0, 0, o.text ?? '', o.textFill ?? '#fff', { fs: o.fs ?? 9.5, icon: o.color ?? INK });
    return g;
  }
  /** Onde discrète à l'arrivée d'un signal. */
  private ripple(at: Pt, color: string): void {
    const ring = el(
      'circle',
      { cx: at[0], cy: at[1], r: 3, fill: 'none', stroke: color, 'stroke-width': 2 },
      this.L.fx,
    );
    gsap.to(ring, {
      attr: { r: 16 },
      opacity: 0,
      duration: 0.45,
      ease: 'power2.out',
      onComplete: () => {
        ring.remove();
      },
    });
  }

  /** Bulle qui pulse au-dessus d'une entité tant qu'on attend (ex. acks=all). */
  hold(id: string, color: string = COL.orange): { release(): void } {
    const p = this.screenOf(id);
    if (!p)
      return {
        release() {
          /* rien à libérer */
        },
      };
    const g = el('g', { transform: `translate(${p[0] + 26} ${p[1] - 6})` }, this.L.fx);
    const ring = el('circle', { r: 9, fill: 'none', stroke: color, 'stroke-width': 2.5 }, g);
    el('circle', { r: 5.5, fill: color, stroke: INK, 'stroke-width': 1.4 }, g);
    const t = gsap.to(ring, {
      attr: { r: 15 },
      opacity: 0.1,
      duration: 0.7,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut',
    });
    this.tweens.add(t);
    return {
      release: () => {
        t.kill();
        this.tweens.delete(t);
        gsap.to(g, {
          opacity: 0,
          duration: 0.25,
          onComplete: () => {
            g.remove();
          },
        });
      },
    };
  }

  /* ---------- cartes ---------- */
  private cardRect(s: CardSpec): Box {
    const [x, y] = P(s.x, s.y, s.z ?? 0),
      r = this.ents.get(s.id)?.real;
    return { x: x + (s.dx ?? 0), y: y + (s.dy ?? 0), w: r ? r.w : s.w, h: r ? r.h : s.h };
  }
  /** Une carte s'agrandit si son texte dépasse : jamais de texte coupé. */
  private fitCard(e: Ent, s: CardSpec): void {
    const ox = s.dx ?? 0,
      oy = s.dy ?? 0;
    let x1 = -Infinity,
      y1 = -Infinity;
    for (const t of e.body.querySelectorAll('text')) {
      const b = bboxOf(t);
      if (!b) continue;
      x1 = Math.max(x1, b.x + b.width);
      y1 = Math.max(y1, b.y + b.height);
    }
    const w = Math.max(s.w, x1 - ox + 14),
      h = Math.max(s.h, y1 - oy + 10);
    e.real = { w, h };
    if (w === s.w && h === s.h) return;
    for (const r of e.body.querySelectorAll('.card-bg')) {
      r.setAttribute('width', String(w));
      r.setAttribute('height', String(h));
    }
  }

  /* ---------- effets ---------- */
  private screenOf(at: string | Pt): Pt | null {
    if (typeof at !== 'string') return at;
    const e = this.ents.get(at);
    if (!e) return null;
    if (e.s.type === 'card') {
      const r = this.cardRect(e.s);
      return [r.x + r.w / 2, r.y];
    }
    const [w, d, h] = this.size(e.s);
    return P(e.s.x + w / 2, e.s.y + d / 2, h);
  }
  /** Point d'arrivée d'un vol : haut d'un bloc, bord d'une carte, case d'un log. */
  anchorOf(at: Target, side?: Side): Pt | null {
    if (isPt(at)) return at;
    if (typeof at === 'object') {
      const e = this.ents.get(at.log),
        d = this.logs.get(at.log);
      if (e?.s.type !== 'log' || !d) return null;
      const start = this.windowStart(at.log),
        off = at.off ?? d.next;
      const i = Math.max(-0.6, Math.min(e.s.cells - 1, off - start));
      return P(e.s.x + 0.2 + i * CELL + CELL / 2, e.s.y + 0.55, 0.6);
    }
    const e = this.ents.get(at);
    if (!e) return null;
    if (e.s.type === 'card') {
      const r = this.cardRect(e.s);
      switch (side) {
        case 'l':
          return [r.x, r.y + r.h / 2];
        case 'r':
          return [r.x + r.w, r.y + r.h / 2];
        case 'b':
          return [r.x + r.w / 2, r.y + r.h];
        case 't':
          return [r.x + r.w / 2, r.y];
        default:
          return [r.x + r.w / 2, r.y + r.h / 2];
      }
    }
    const [w, d, h] = this.size(e.s);
    return P(e.s.x + w / 2, e.s.y + d / 2, h * (side === 'mid' ? 0.5 : 1));
  }
  /** Explosion de réussite (cercle) ou d'échec (croix rouge). */
  burst(at: string | Pt, kind: 'ok' | 'fail' = 'ok', color?: string): void {
    const p = this.screenOf(at);
    if (!p) return;
    const g = el('g', { transform: `translate(${p[0]} ${p[1]})` }, this.L.fx);
    const fail = kind === 'fail';
    const ring = el(
      'circle',
      {
        r: 4,
        fill: 'none',
        stroke: fail ? COL.red : (color ?? INK),
        'stroke-width': fail ? 2.6 : 2,
      },
      g,
    );
    if (fail)
      el(
        'path',
        {
          d: 'M-4,-4 L4,4 M4,-4 L-4,4',
          stroke: COL.red,
          'stroke-width': 2.6,
          'stroke-linecap': 'round',
        },
        g,
      );
    gsap.to(ring, {
      attr: { r: fail ? 22 : 15 },
      opacity: 0,
      duration: fail ? 0.7 : 0.45,
      ease: 'power2.out',
    });
    gsap.to(g, {
      opacity: 0,
      duration: fail ? 0.7 : 0.45,
      delay: fail ? 0.25 : 0,
      onComplete: () => {
        g.remove();
      },
    });
  }
  private spot(s: Spec): void {
    if (!this.ents.has(s.id)) return;
    const [w, d] = this.size(s),
      [x, y] = P(s.x + w / 2, s.y + d / 2, 0);
    const c = el(
      'ellipse',
      { cx: x, cy: y, rx: 10, ry: 5, fill: 'none', stroke: INK, 'stroke-width': 1.6 },
      this.L.pads,
    );
    gsap.to(c, {
      attr: { rx: Math.min(14, w + d) * 22, ry: Math.min(14, w + d) * 11 },
      opacity: 0,
      duration: 0.9,
      ease: 'power2.out',
      onComplete: () => {
        c.remove();
      },
    });
  }
  /** Bulle de texte qui apparaît au-dessus d'une entité puis s'efface. */
  flash(id: string | Pt, text: string, fill = '#fff', o: FlashOptions = {}): void {
    const at = this.screenOf(id);
    if (!at) return;
    const g = el('g', {}, this.L.fx);
    pill(g, 0, 0, text, fill, { fs: 11.5 });
    const bounds = bboxOf(g);
    const st = { lift: 0, opacity: 0 };
    const put = (): void => {
      const c = this.cam;
      const margin = 6;
      const anchor = this.screenOf(id) ?? at;
      g.style.opacity = String(st.opacity);
      if (!bounds?.width || !bounds.height) {
        g.setAttribute('transform', `translate(${anchor[0]} ${anchor[1] - (o.dy ?? 52)})`);
        return;
      }

      const scale = Math.min(
        1,
        (c.w - 2 * margin) / bounds.width,
        (c.h - 2 * margin) / bounds.height,
      );
      const left = bounds.x * scale;
      const right = (bounds.x + bounds.width) * scale;
      const top = bounds.y * scale;
      const bottom = (bounds.y + bounds.height) * scale;
      const x = Math.max(c.x + margin - left, Math.min(c.x + c.w - margin - right, anchor[0]));
      const minY = c.y + margin - top;
      const maxY = c.y + c.h - margin - bottom;
      const preferredY = anchor[1] - (o.dy ?? 52);
      const y = Math.max(minY, Math.min(maxY, preferredY));
      const rect = { x0: x + left, x1: x + right, y0: y + top, y1: y + bottom };
      const offset =
        [this.freeDy(rect, -1), this.freeDy(rect, 1)]
          .filter((d) => y + d >= minY && y + d <= maxY)
          .sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? 0;
      const animatedY = Math.max(minY, Math.min(maxY, y + offset + st.lift));
      g.setAttribute('transform', `translate(${x} ${animatedY}) scale(${scale})`);
    };
    put();
    const animation = gsap
      .timeline({
        onComplete: () => {
          this.flashes.delete(put);
          g.remove();
        },
      })
      .fromTo(st, { lift: 8 }, { opacity: 1, lift: 0, duration: 0.35, onUpdate: put })
      .to(st, { opacity: 0, lift: -8, duration: 0.4, delay: (o.ms ?? 1800) / 1000, onUpdate: put });
    this.flashes.set(put, animation);
  }

  /* ---------- logs de partition ---------- */
  /** Messages présents dans le log (lecture seule ; voir `updateRecs` pour les modifier). */
  recs(id: string): readonly Readonly<Rec>[] {
    return this.logs.get(id)?.recs ?? [];
  }
  /**
   * Modifie les messages d'un log : `fn` renvoie le message (éventuellement modifié) à garder,
   * ou `null` pour le retirer. Le log est redessiné.
   */
  updateRecs(id: string, fn: (r: Readonly<Rec>) => Rec | null): void {
    const d = this.logs.get(id);
    if (!d) return;
    d.recs = d.recs.map((r) => fn(r)).filter((r): r is Rec => r !== null);
    this.drawGroup(id);
  }
  /** Style du drapeau (HW par défaut, LSO pour les transactions…). */
  setFlag(id: string, flag: { color: string; text: string }): void {
    const d = this.logs.get(id);
    if (!d) return;
    d.flagColor = flag.color;
    d.flagText = flag.text;
    d.flag?.g.remove();
    d.flag = null;
    this.drawLog(id, true);
  }
  /** Prochain offset du log (0 si le log n'existe pas). */
  end(id: string): number {
    return this.logs.get(id)?.next ?? 0;
  }
  rec(id: string, off: number): Rec | undefined {
    return this.logs.get(id)?.recs.find((r) => r.off === off);
  }
  private logSpec(id: string): LogSpec | null {
    const s = this.ents.get(id)?.s;
    return s?.type === 'log' ? s : null;
  }
  /** Premier offset visible dans la fenêtre du log. */
  windowStart(id: string): number {
    const s = this.logSpec(id);
    if (!s) return 0;
    const grp = s.group;
    let maxEnd = this.end(id);
    if (grp)
      for (const [lid, le] of this.ents)
        if (le.s.type === 'log' && le.s.group === grp && this.logs.has(lid))
          maxEnd = Math.max(maxEnd, this.end(lid));
    let start = Math.max(0, maxEnd - s.cells + (s.full ? 0 : 1));
    // keepFirst : la fenêtre commence au plus vieux message encore présent (rétention, compaction)
    const d = this.logs.get(id);
    if (s.keepFirst && d)
      start = Math.max(start, d.recs[0] ? Math.min(d.recs[0].off, d.next) : d.next);
    return start;
  }
  /** Ajoute un message en fin de log ; renvoie son offset (−1 si le log n'existe pas). */
  append(id: string, rec: NewRec = {}): number {
    const d = this.logs.get(id);
    if (!d) return -1;
    const off = d.next++;
    d.recs.push({ ...rec, off });
    if (d.recs.length > 80) d.recs.splice(0, d.recs.length - 80);
    this.drawGroup(id);
    return off;
  }
  /** Remplit un log d'un coup, sans animation. */
  fill(id: string, recs: readonly NewRec[], next?: number): void {
    const d = this.logs.get(id);
    if (!d) return;
    d.recs = recs.map((r, i) => ({ ...r, off: r.off ?? i }));
    d.next = next ?? (d.recs.at(-1)?.off ?? -1) + 1;
    this.drawGroup(id, true);
  }
  truncate(id: string, endOff: number): void {
    const d = this.logs.get(id);
    if (!d) return;
    d.recs = d.recs.filter((r) => r.off < endOff);
    d.next = Math.min(d.next, endOff);
    this.drawGroup(id);
  }
  dropBefore(id: string, off: number): void {
    const d = this.logs.get(id);
    if (!d) return;
    d.recs = d.recs.filter((r) => r.off >= off);
    this.drawGroup(id);
  }
  setHw(id: string, hw: number | null): void {
    const d = this.logs.get(id);
    if (!d || d.hw === hw) return;
    d.hw = hw;
    this.drawLog(id);
  }
  /** Pose (ou retire, avec `null`) un curseur de lecture sous le log. */
  cursor(id: string, name: string, c: Cursor | null): void {
    const d = this.logs.get(id);
    if (!d) return;
    if (c === null) {
      const { [name]: _removed, ...rest } = d.cursors;
      d.cursors = rest;
    } else d.cursors[name] = c;
    this.drawLog(id);
  }
  private drawGroup(id: string, instant = false): void {
    const grp = this.logSpec(id)?.group;
    if (!grp) {
      this.drawLog(id, instant);
      return;
    }
    for (const [lid, le] of this.ents)
      if (le.s.type === 'log' && le.s.group === grp && this.logs.has(lid))
        this.drawLog(lid, instant);
  }
  private drawLog(id: string, instant = false): void {
    const e = this.ents.get(id),
      d = this.logs.get(id);
    if (e?.s.type !== 'log' || !d) return;
    const s = e.s,
      start = this.windowStart(id),
      n = s.cells;
    const seen = new Set<number>();
    for (const r of d.recs) {
      const i = r.off - start;
      if (i < 0 || i >= n) continue;
      seen.add(r.off);
      const lx = 0.2 + i * CELL + (CELL - 0.66) / 2;
      let c = d.cubes.get(r.off);
      if (!c) {
        const view: CubeView = {
          g: el('g', {}, e.extra),
          caption: el('g', { 'pointer-events': 'none' }, e.extra),
          inner: null,
          pos: { x: lx, z: instant ? 0.3 : 2.2, o: instant ? 1 : 0 },
          key: null,
        };
        d.cubes.set(r.off, view);
        if (!instant)
          gsap.to(view.pos, {
            z: 0.3,
            o: 1,
            duration: 0.55,
            ease: 'bounce.out',
            onUpdate: () => {
              this.placeCube(view);
            },
          });
        c = view;
      } else if (Math.abs(c.pos.x - lx) > 0.01) {
        const view = c;
        if (instant) view.pos.x = lx;
        else
          gsap.to(view.pos, {
            x: lx,
            duration: 0.45,
            ease: 'power2.inOut',
            onUpdate: () => {
              this.placeCube(view);
            },
          });
      }
      const key = `${r.color}|${r.lost}|${r.label}|${r.dup}|${r.ghost}|${r.messageId}`;
      let inner = c.inner;
      if (c.key !== key || !inner) {
        c.key = key;
        c.g.replaceChildren();
        inner = el('g', {}, c.g);
        c.inner = inner;
        cube(inner, r.lost ? COL.pink : (r.color ?? COL.orange), r.label ?? String(r.off), {
          dash: Boolean(r.dup),
        });
        c.caption.replaceChildren();
        if (r.messageId !== undefined) {
          el(
            'text',
            {
              x: 0,
              y: 17,
              'text-anchor': 'middle',
              'font-size': 8,
              fill: INK,
              'paint-order': 'stroke',
              stroke: '#fff',
              'stroke-width': 3,
              'stroke-linejoin': 'round',
            },
            c.caption,
          ).textContent = `m${r.messageId}`;
          el('title', {}, inner).textContent =
            `Message m${r.messageId} · offset ${r.off} · clé ${r.key ?? 'absente'}${r.dup ? ' · doublon' : ''}`;
        }
        inner.classList.toggle('lost', Boolean(r.lost));
        inner.classList.toggle('ghost', Boolean(r.ghost));
      }
      inner.classList.toggle('above', d.hw !== null && r.off >= d.hw);
      this.placeCube(c);
    }
    for (const [off, c] of d.cubes)
      if (!seen.has(off)) {
        d.cubes.delete(off);
        if (instant) {
          c.g.remove();
          c.caption.remove();
        } else
          gsap.to(c.pos, {
            o: 0,
            z: c.pos.z + (off < start ? 0 : 1),
            duration: 0.35,
            onUpdate: () => {
              this.placeCube(c);
            },
            onComplete: () => {
              c.g.remove();
              c.caption.remove();
            },
          });
      }
    // séparateurs de segments
    e.segG?.remove();
    e.segG = null;
    if (s.seg) {
      const segG = el('g', {}, e.extra);
      e.segG = segG;
      for (let off = start + 1; off < start + n; off++)
        if (off % s.seg === 0) {
          const x = 0.2 + (off - start) * CELL - 0.02;
          el(
            'polyline',
            {
              points: [P(x, -0.15, 0.3), P(x, 1.25, 0.3), P(x, 1.25, 1.1)]
                .map((p) => p.join(','))
                .join(' '),
              stroke: INK,
              'stroke-width': 2.2,
              fill: 'none',
              'stroke-linecap': 'round',
            },
            segG,
          );
        }
    }
    this.drawFlag(e, d, start, n, instant);
    this.drawCursors(e, d, start, n);
    // En SVG, l’ordre du DOM tient lieu de z-index : toutes les légendes passent après les cubes.
    for (const c of d.cubes.values()) e.extra.append(c.caption);
  }
  private drawFlag(e: Ent, d: LogData, start: number, n: number, instant: boolean): void {
    if (d.hw === null || d.hw - start < 0 || d.hw - start > n) {
      if (d.flag) {
        gsap.killTweensOf(d.flag);
        d.flag.g.remove();
        d.flag = null;
      }
      return;
    }
    const fx = 0.2 + (d.hw - start) * CELL,
      color = d.flagColor ?? COL.red;
    if (!d.flag) {
      const g = el('g', { class: 'hw' }),
        [x0, y0] = P(0, 1.1, 0.3),
        [x1, y1] = P(0, 1.1, 2.5);
      el(
        'line',
        {
          x1: x0,
          y1: y0,
          x2: x1,
          y2: y1,
          stroke: color,
          'stroke-width': 2.4,
          'stroke-linecap': 'round',
        },
        g,
      );
      const [a, b] = P(0.7, 1.1, 2.28),
        [c2, d2] = P(0, 1.1, 2.05);
      el(
        'polygon',
        {
          points: `${x1},${y1} ${a},${b} ${c2},${d2}`,
          fill: color,
          stroke: INK,
          'stroke-width': 1.2,
          'stroke-linejoin': 'round',
        },
        g,
      );
      el(
        'text',
        { x: x1 - 5, y: y1 + 4, 'text-anchor': 'end', class: 'hw-txt', fill: color },
        g,
      ).textContent = d.flagText ?? 'HW';
      d.flag = { g, x: fx };
    }
    const f = d.flag;
    e.extra.appendChild(f.g);
    const put = (): void => {
      const [x, y] = P(f.x, 0, 0);
      f.g.setAttribute('transform', `translate(${x} ${y})`);
    };
    gsap.killTweensOf(f);
    if (instant) f.x = fx;
    else gsap.to(f, { x: fx, duration: 0.4, ease: 'power2.out', onUpdate: put });
    put();
  }
  /** Curseurs de lecture : triangles posés au sol devant la partition. */
  private drawCursors(e: Ent, d: LogData, start: number, n: number): void {
    e.curG?.remove();
    e.curG = null;
    const list = Object.values(d.cursors);
    if (!list.length) return;
    const curG = el('g', {}, e.extra);
    e.curG = curG;
    for (const c of list.sort((a, b) => (b.hollow ? 1 : 0) - (a.hollow ? 1 : 0))) {
      const y0 = 1.3 + (c.row ?? 0) * 0.62;
      const out = c.off < start;
      const x = out ? 0.25 : 0.2 + Math.min(n, c.off - start) * CELL + CELL / 2;
      const tri = out
        ? [P(x - 0.2, y0 + 0.22), P(x + 0.3, y0), P(x + 0.3, y0 + 0.45)]
        : [P(x, y0), P(x - 0.26, y0 + 0.46), P(x + 0.26, y0 + 0.46)];
      el(
        'polygon',
        {
          points: tri.map((p) => p.join(',')).join(' '),
          fill: c.hollow ? '#fff' : c.color,
          stroke: c.hollow ? c.color : INK,
          'stroke-width': c.hollow ? 2 : 1.3,
          'stroke-linejoin': 'round',
        },
        curG,
      );
      const prefix = c.label ? `${c.label} · ` : '';
      const offsetLabel = c.hollow ? 'Commit' : 'Offset';
      const outTxt = c.compact
        ? c.hollow
          ? ''
          : `${prefix}−${start - c.off}`
        : `${prefix}${offsetLabel} ${c.off} · ${start - c.off} hors champ`;
      const txt = out ? outTxt : c.label;
      if (txt) {
        const [tx, ty] = P(x + 0.4, y0 + 0.4);
        el(
          'text',
          {
            x: tx,
            y: ty + (out ? (c.hollow ? 22 : 7) : 3),
            class: out ? 'cur-txt cur-txt--outside' : 'cur-txt',
            fill: c.lcolor ?? INK,
            'aria-label': out
              ? `${prefix}${offsetLabel} ${c.off}, ${start - c.off} positions avant le début affiché (offset ${start}).`
              : null,
          },
          curG,
        ).textContent = txt;
      }
    }
  }
  private placeCube(c: CubeView): void {
    const [x, y] = P(c.pos.x, 0.22, c.pos.z);
    c.g.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    c.g.style.opacity = String(c.pos.o);
    c.caption.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
    c.caption.style.opacity = String(c.pos.o);
  }

  /* ---------- caméra ---------- */
  private bounds(): Box {
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    const add = ([x, y]: Pt): void => {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    };
    const shift = ([x, y]: Pt, dx: number, dy: number): Pt => [x + dx, y + dy];
    for (const [id, e] of this.ents) {
      if (this.focus && !this.focus.includes(id)) continue;
      const s = e.s,
        z = s.z ?? 0;
      if (s.type === 'card') {
        const r = this.cardRect(s);
        add([r.x, r.y]);
        add([r.x + r.w, r.y + r.h + 5]);
        continue;
      }
      const [w, d, h] = this.size(s);
      const corners: Size[] = [
        [0, 0, 0],
        [w, 0, 0],
        [0, d, 0],
        [w, d, 0],
        [0, 0, h],
        [w, d, h],
      ];
      for (const [a, b, c] of corners) add(P(s.x + a, s.y + b, z + c));
      const top = P(s.x + w / 2, s.y + d / 2, h),
        endPt = P(s.x + w, s.y + d / 2, h);
      const labelLen = (s.label ?? '').length;
      if (s.label && s.labelAt === 'back') {
        const bk = P(s.x, s.y, h);
        add(shift(bk, -90, -30));
        add(shift(bk, 90, -30));
      } else if (s.label && s.labelAt === 'front') {
        const fr = P(s.x + w, s.y + d, h);
        add(shift(fr, -120, 36));
        add(shift(fr, 120, 36));
      } else if (s.label) add(shift(top, 0, -44));
      if (s.type === 'log' && s.label && s.labelAt === 'end')
        add(shift(endPt, 26 + labelLen * 6.6, 0));
      else if (s.type === 'log' && s.label)
        add(shift(P(s.x, s.y + d / 2, h), -26 - labelLen * 6.6, 0));
      if (s.type === 'log' && Object.keys(this.logs.get(id)?.cursors ?? {}).length)
        add(P(s.x + w, s.y + d + 1.6));
      const lw = s.label ? (s.label + (s.badge ? ' · ' + s.badge : '')).length * 7.3 + 46 : 0;
      if (s.labelAt === 'right') add(shift(P(s.x + w, s.y + d / 2), lw, 0));
      if (s.labelAt === 'left') add(shift(P(s.x, s.y + d / 2), -lw, 0));
      if (s.label && !s.labelAt && s.type !== 'log') {
        add(shift(top, -lw / 2, -40));
        add(shift(top, lw / 2, -40));
      }
      if (s.note) add(shift(endPt, 120, 0));
    }
    if (x0 === Infinity) return { x: -500, y: -300, w: 1000, h: 600 };
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  panBy(dx: number, dy: number): void {
    const scale = this.svg.getScreenCTM()?.a;
    if (!scale || (!dx && !dy)) return;
    this.manualCamera = true;
    gsap.killTweensOf(this.cam);
    this.cam.x -= dx / scale;
    this.cam.y -= dy / scale;
    this.applyCam();
  }

  zoomBy(factor: number, clientX?: number, clientY?: number): void {
    const level = Math.max(0.5, Math.min(4, this.zoomLevel * factor));
    if (level === this.zoomLevel) return;
    const c = this.cam;
    const matrix = this.svg.getScreenCTM();
    const point =
      matrix && clientX !== undefined && clientY !== undefined
        ? new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse())
        : { x: c.x + c.w / 2, y: c.y + c.h / 2 };
    const anchorX = Math.max(c.x, Math.min(c.x + c.w, point.x));
    const anchorY = Math.max(c.y, Math.min(c.y + c.h, point.y));
    const scale = this.zoomLevel / level;
    this.zoomLevel = level;
    this.manualCamera = true;
    gsap.killTweensOf(c);
    c.x = anchorX + (c.x - anchorX) * scale;
    c.y = anchorY + (c.y - anchorY) * scale;
    c.w *= scale;
    c.h *= scale;
    this.applyCam();
  }

  resetCamera(): void {
    this.manualCamera = false;
    this.zoomLevel = 1;
    this.fit(true);
  }

  private fit(instant: boolean, duration = 1): void {
    if (this.manualCamera) return;
    const W = this.svg.clientWidth || 1000,
      H = this.svg.clientHeight || 600,
      r = W / H;
    const b = this.bounds(),
      pad = 30;
    let w = Math.max(b.w + pad * 2, 620),
      h = Math.max(b.h + pad * 2, 360);
    if (w / h > r) h = w / r;
    else w = h * r;
    const target = { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h };
    gsap.killTweensOf(this.cam);
    if (instant) {
      Object.assign(this.cam, target);
      this.applyCam();
    } else
      gsap.to(this.cam, {
        ...target,
        duration,
        ease: 'power3.inOut',
        onUpdate: () => {
          this.applyCam();
        },
      });
  }
  private applyCam(): void {
    const c = this.cam;
    this.svg.setAttribute(
      'viewBox',
      `${c.x.toFixed(1)} ${c.y.toFixed(1)} ${c.w.toFixed(1)} ${c.h.toFixed(1)}`,
    );
    for (const position of this.flashes.keys()) position();
  }
}
