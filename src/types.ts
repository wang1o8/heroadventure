/**
 * [name, defaultVisible, count]
 */
export type LayerDef = [string, boolean, number];

/**
 * [pathId, spriteName, pivotX, pivotY, ppu, rectW, rectH, rectX?, rectY?]
 */
export type SpriteRef = [
  string,
  string,
  number,
  number,
  number,
  number,
  number,
  number?,
  number?,
];

/**
 * [spriteIdx, layerIdx, x, y, a, b, c, d, sortingLayer, sortingOrder, alpha]
 */
export type DrawRow = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

/**
 * [dx, dy, pngWidth, pngHeight]
 */
export type SpriteOffset = [number, number, number, number];

export type OffsetMap = Record<string, SpriteOffset>;

export interface TileCoord {
  x: number;
  y: number;
  z?: number;
}

export interface CameraBorder {
  xMin: number;
  yMin: number;
  xMax: number;
  yMax: number;
  noScrolling: boolean;
  anchorTile: TileCoord;
  mMapWidth: number;
  mMapHeight: number;
}

export interface GatewayData {
  x: number;
  y: number;
  targetMapId: string;
  targetX: number;
  targetY: number;
  saveId: number;
  enabled: boolean;
}

export interface DoorData {
  saveId: number;
  open: boolean;
  passPos: TileCoord[];
}

export interface BlockerData {
  passPos?: { x: number; y: number }[];
  x: number;
  y: number;
  w: number;
  h: number;
  saveId: number;
}

export interface MapData {
  id: string;
  name: string;
  layers: LayerDef[];
  refs: SpriteRef[];
  rows: DrawRow[];
  camera: CameraBorder | null;
  gateways: GatewayData[];
  doors: DoorData[];
  blockers: BlockerData[];
}

export interface MapIndexEntry {
  id: string;
  name: string;
  tiles: number;
  sprites: number;
  draw: number;
  gateways: number;
  blockers: number;
  exported: boolean;
}

export interface GridPoint {
  a: number;
  b: number;
}

export interface WorldPoint {
  x: number;
  y: number;
}

export interface WorldBounds {
  minA: number;
  maxA: number;
  minB: number;
  maxB: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface ComputedSpriteMetrics {
  /** Local left offset relative to pivot (in 64px-per-unit world pixels) */
  localX: number;
  /** Local top offset relative to pivot (in 64px-per-unit world pixels) */
  localY: number;
  /** Width in world pixels */
  width: number;
  /** Height in world pixels */
  height: number;
}

/* ===== Phase 2: NPC, Dialogue, Relations & World Map ===== */

export interface DialogueChoice {
  label: string;
  next: string | null;
  favorDelta?: number;
  minFavor?: number;
  setFlag?: string;
}

export interface DialogueNode {
  text: string;
  choices: DialogueChoice[];
}

export interface NpcDef {
  uid?: number;
  id: string;
  name: string;
  title: string;
  faction: string;
  factionId?: number;
  isWildBeast?: boolean;
  isBandit?: boolean;
  mapId: string;
  a: number;
  b: number;
  spriteId: string;
  portraitId: string;
  initialFavor: number;
  greetingNode: string;
  dialogues: Record<string, DialogueNode>;
}

/** [x, y, targetMapId, targetX, targetY] */
export type RouteDoor = [number, number, string, number, number];
export type RoutesGraph = Record<string, RouteDoor[]>;

export interface RelationRank {
  label: string;
  color: string;
  min: number;
}

