/* Types partagés par le moteur et les scènes. */
import type { IconName } from './icons';
import type { World } from './world';

export type { IconName } from './icons';

/** Point écran (pixels SVG). */
export type Pt = readonly [number, number];
/** Encombrement [largeur x, profondeur y, hauteur z] en unités de grille. */
export type Size = readonly [number, number, number];

/* ---------- texte riche ---------- */
/** Segment : texte seul, ou `[texte, couleur, gras]`. */
export type Seg = string | readonly [text: string, color?: string | undefined, bold?: boolean];
/** Ligne : chaîne simple, ou liste de segments. */
export type RichLine = string | readonly Seg[];

/* ---------- entités ---------- */
export type LabelAt = 'top' | 'back' | 'front' | 'right' | 'left' | 'end';

interface BaseSpec {
  id: string;
  x: number;
  y: number;
  z?: number;
  label?: string | null;
  labelAt?: LabelAt;
  labelFill?: string;
  /** Pastille de couleur devant l'étiquette. */
  dot?: string | null;
  badge?: string | null;
  badgeFill?: string;
  note?: string | null;
  noteFill?: string;
  down?: boolean;
  dim?: boolean;
  /** Retard d'apparition, en secondes. */
  delay?: number;
  /** Ajustement de l'ordre de dessin. */
  depth?: number;
  /** Clé de la fiche explicative ouverte au clic (glossaire de la formation). */
  info?: string | null;
}

export type BlockShape = 'hexagon' | 'octagon' | 'capsule' | 'cylinder';

export interface BlockSpec extends BaseSpec {
  type: 'block';
  shape?: BlockShape;
  w?: number;
  d?: number;
  h?: number;
  color?: string;
  name?: string;
  fs?: number;
  /** Pictogramme posé droit sur le dessus ; le nom passe alors sur une plaque lisible. */
  icon?: IconName;
  iconFill?: string;
}
export interface ServerSpec extends BaseSpec {
  type: 'server';
  color?: string;
  name?: string;
  slow?: boolean;
}
export interface PadSpec extends BaseSpec {
  type: 'pad';
  w: number;
  d: number;
  color?: string;
  dashed?: boolean;
  stroke?: string;
}
export interface CylSpec extends BaseSpec {
  type: 'cyl';
  r?: number;
  h?: number;
  color?: string;
  bands?: number;
  name?: string;
  fs?: number;
  /** Pictogramme posé droit sur le dessus ; le nom passe alors sur une plaque lisible. */
  icon?: IconName;
}
export interface LogSpec extends BaseSpec {
  type: 'log';
  cells: number;
  /** Les logs d'un même groupe partagent la même fenêtre d'offsets. */
  group?: string;
  /** La fenêtre peut se remplir entièrement (sinon une case reste libre en bout). */
  full?: boolean;
  /** La fenêtre commence au plus vieux message encore présent (rétention, compaction). */
  keepFirst?: boolean;
  /** Taille d'un segment : un séparateur est dessiné tous les `seg` offsets. */
  seg?: number;
}
export interface CardSpec extends BaseSpec {
  type: 'card';
  w: number;
  h: number;
  /** Décalage écran par rapport au point iso (x, y, z). */
  dx?: number;
  dy?: number;
  title?: string;
  sub?: string;
  lines?: readonly RichLine[];
  fs?: number;
  lh?: number;
  fill?: string;
  hl?: boolean;
  dashed?: boolean;
  downText?: string;
}

export type Spec = BlockSpec | ServerSpec | PadSpec | CylSpec | LogSpec | CardSpec;
export type SpecType = Spec['type'];
/** Modification partielle d'une entité, quel que soit son type. */
export type SpecPatch = Partial<Omit<BlockSpec, 'type' | 'id'>> &
  Partial<Omit<CardSpec, 'type' | 'id'>> &
  Partial<Omit<LogSpec, 'type' | 'id'>> &
  Partial<Omit<ServerSpec, 'type' | 'id'>>;

/* ---------- liens ---------- */
/** Ancrage au sol : c centre, e bout +x, s début, n côté −y, f côté +y, ou décalage [dx, dy]. */
export type Port = 'c' | 'e' | 's' | 'n' | 'f' | readonly [number, number];
export type Via = 'xy' | 'yx' | 'direct';

export interface LinkSpec {
  id: string;
  from: string;
  to: string;
  fromAt?: Port;
  toAt?: Port;
  via?: Via;
  flow?: boolean;
  hidden?: boolean;
  cut?: boolean;
  thick?: boolean;
  color?: string;
  label?: string;
  /** Position de l'étiquette le long du lien, de 0 à 1. */
  labelAt?: number;
  labelFill?: string;
}

/* ---------- paquets ---------- */
/** Côté d'arrivée d'un vol : l, r, t, b pour une carte ; mid pour mi-hauteur d'un bloc. */
export type Side = 'l' | 'r' | 't' | 'b' | 'mid';
/** Cible d'un vol : une entité, un point écran, ou une case de log. */
export type Target = string | Pt | { log: string; off?: number };

/**
 * Style des requêtes et acks lancés par `fly` :
 * - `classic` : bille en arc (défaut) ;
 * - `signal` : impulsion lumineuse qui suit le câble (ou la ligne droite), pastille quand il y a un texte ;
 * - `requests` : seuls requêtes et acks passent en `signal`, les messages gardent leur bille en arc.
 */
export type PacketStyle = 'classic' | 'signal' | 'requests';

export interface PacketOptions {
  /** `drone` : petit robot volant qui porte une caisse de la couleur du paquet, quel que soit le style. */
  kind?: 'msg' | 'req' | 'ack' | 'batch' | 'drone';
  /* `undefined` accepté : les scènes passent souvent une valeur facultative (couleur d'un message, libellé). */
  color?: string | undefined;
  r?: number;
  text?: string | null | undefined;
  textFill?: string;
  fs?: number;
  /** Au-dessus des entités (couche effets). */
  top?: boolean;
}
export interface TravelOptions extends PacketOptions {
  /** Durée du trajet, en secondes. */
  dur?: number;
  ease?: string;
  /** Le paquet s'arrête et échoue à cette fraction du trajet. */
  failAt?: number;
  /** Petite explosion à l'arrivée (par défaut : oui). */
  pop?: boolean;
  onArrive?: () => void;
  onDrop?: () => void;
  onFail?: () => void;
}
export interface SendOptions extends TravelOptions {
  back?: boolean;
}
export interface FlyOptions extends TravelOptions {
  fromAt?: Side;
  toAt?: Side;
  lift?: number;
}
export interface RunOptions extends TravelOptions {
  fromAt?: Port;
  toAt?: Port;
  via?: Via;
}

/* ---------- logs ---------- */
/** Message posé dans un log. Les scènes peuvent y ranger leurs propres données dans `data`. */
export interface Rec {
  off: number;
  /** Identité du message, conservée lors des renvois, distincte de son offset. */
  messageId?: number;
  color?: string;
  label?: string;
  key?: string | null;
  lost?: boolean;
  dup?: boolean;
  ghost?: boolean;
  /** Numéro métier (séquence, commande…). */
  n?: number;
  value?: string | null;
  /** Tombstone (valeur nulle) : efface la clé à la compaction. */
  tomb?: boolean;
  /* transactions */
  /** Numéro de la transaction qui a écrit ce message. */
  tx?: number;
  /** Transaction encore ouverte : invisible en read_committed. */
  open?: boolean;
  /** Message d'une transaction annulée. */
  aborted?: boolean;
  /** Marqueur de fin de transaction (commit ou abort). */
  marker?: boolean;
}
export type NewRec = Omit<Rec, 'off'> & { off?: number };

export interface Cursor {
  off: number;
  color: string;
  hollow?: boolean;
  row?: number;
  label?: string | null;
  lcolor?: string;
  /** Hors du champ affiché : un rappel court (« A · −46 ») et rien pour un curseur creux. */
  compact?: boolean;
}

/* ---------- interface ---------- */
export type Tone = '' | 'good' | 'warn' | 'bad';
export type MetricValue = string | number;
export interface Metric {
  key: string;
  label: string;
  value: MetricValue;
  tone: Tone;
}
/** [clé, libellé, lecture de la valeur (éventuellement avec un ton)] */
export type WatchItem = readonly [
  key: string,
  label: string,
  read: () => MetricValue | readonly [MetricValue, Tone],
];
export interface Control {
  label: string;
  fn: (w: World) => void;
  on?: () => boolean;
  danger?: boolean;
}
/** Forme d'une entrée de légende : pastille (défaut) ou trait, pour les requêtes en style signal. */
export type LegendShape = 'dot' | 'signal';
export type Legend = readonly (
  | readonly [color: string, label: string]
  | readonly [color: string, label: string, shape: LegendShape]
)[];

export interface WorldUi {
  metrics: Metric[];
  controls: Control[];
  legend: Legend | null;
  tick: number;
}

/* ---------- scènes ---------- */
export type StepFn = (w: World) => void;
export interface SceneDef {
  legend?: Legend;
  steps: Record<string, StepFn>;
}

/** Déclare une scène : une fonction par étape, du même `id` que dans le Markdown. */
export const defineScene = (def: SceneDef): SceneDef => def;

/** Ce que le composant SceneStage expose à l'application (raccourcis clavier). */
export interface StageApi {
  replay(): void;
  togglePause(): void;
}
