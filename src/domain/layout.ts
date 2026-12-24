import { resolveId } from './names';
import { ME, type Id, type Person, type Relation } from './types';

export interface MapNode {
  id: string;
  kind: 'me' | 'person' | 'group';
  x: number;
  y: number;
  ring: number;
  parentId: string | null;
  department: string;
  /** 泡泡代表的人數，含外圈；其他節點為 1。 */
  count: number;
}
export interface MapEdge {
  from: string;
  to: string;
  department: string;
}
export interface MapLayout {
  nodes: MapNode[];
  edges: MapEdge[];
  unlinked: Id[];
  /** 人數多到需要收合部門。 */
  collapsing: boolean;
  /** 第 1 圈起，上下方向還沒拉長的半徑。 */
  ringRadii: number[];
}

/** 任兩個節點中心的最短距離。 */
export const NODE_GAP = 84;
const FIRST_RING = 118;
const RING_STEP = 110;
const LAST_RING = 4;

interface Input {
  people: Person[];
  relations: Relation[];
  /** 已展開的部門名稱。 */
  expanded: ReadonlySet<string>;
  /** 直式畫面把上下拉長，1 以上。 */
  stretchY: number;
  collapseAbove?: number;
}

interface Tree {
  id: string;
  kind: MapNode['kind'];
  department: string;
  ring: number;
  count: number;
  children: Tree[];
}

const byAge = (a: { createdAt: number; id: string }, b: { createdAt: number; id: string }) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);

/** 從「我」一圈一圈往外找，每個人掛在上一圈最早建立關係的人下面。 */
function buildTree(people: Person[], relations: Relation[]): { root: Tree; unlinked: Id[] } {
  const map = new Map(people.map((p) => [p.id, p]));
  const shown = new Map(people.filter((p) => !p.deletedAt).map((p) => [p.id, p]));
  const links = new Map<Id, Id[]>();
  const link = (a: Id, b: Id) => {
    const list = links.get(a);
    if (list) list.push(b);
    else links.set(a, [b]);
  };
  for (const r of relations.filter((x) => !x.deletedAt).sort(byAge)) {
    const [a, b] = [resolveId(r.fromId, map), resolveId(r.toId, map)];
    if (a === b || !shown.has(a) || !shown.has(b)) continue;
    link(a, b);
    link(b, a);
  }

  const root: Tree = { id: ME, kind: 'me', department: '', ring: 0, count: 1, children: [] };
  const seen = new Map<Id, Tree>([[ME, root]]);
  for (let level = [root]; level.length; ) {
    const inLevel = new Set(level.map((t) => t.id));
    const next: Tree[] = [];
    const candidates = [...new Set(level.flatMap((t) => links.get(t.id) ?? []))].filter((id) => !seen.has(id));
    for (const p of candidates.map((id) => shown.get(id)!).sort(byAge)) {
      const parent = seen.get(links.get(p.id)!.find((id) => inLevel.has(id))!)!;
      const t: Tree = { id: p.id, kind: 'person', department: p.department, ring: Math.min(parent.ring + 1, LAST_RING), count: 1, children: [] };
      parent.children.push(t);
      next.push(t);
    }
    for (const t of next) seen.set(t.id, t);
    level = next;
  }
  return { root, unlinked: [...shown.values()].filter((p) => !seen.has(p.id)).sort(byAge).map((p) => p.id) };
}

const size = (t: Tree): number => 1 + t.children.reduce((n, c) => n + size(c), 0);

/** 第 1 圈依部門分組；需要時把整個部門收成一顆泡泡。 */
function groupFirstRing(root: Tree, collapse: boolean, expanded: ReadonlySet<string>): void {
  const groups = new Map<string, Tree[]>();
  for (const t of root.children) groups.set(t.department, [...(groups.get(t.department) ?? []), t]);
  root.children = [...groups].flatMap(([department, list]) => {
    const count = list.reduce((n, t) => n + size(t), 0);
    if (!collapse || expanded.has(department) || count === 1) return list;
    return [{ id: `group:${department}`, kind: 'group' as const, department, ring: 1, count, children: [] }];
  });
}

export function layoutMap({ people, relations, expanded, stretchY, collapseAbove = 30 }: Input): MapLayout {
  const { root, unlinked } = buildTree(people, relations);
  const collapsing = size(root) - 1 > collapseAbove;
  groupFirstRing(root, collapsing, expanded);

  // 最外圈的人和掛在他下面的人同在一圈，所以自己也要佔一格
  const weights = new Map<Tree, number>();
  const weigh = (t: Tree): number => {
    const children = t.children.reduce((n, c) => n + weigh(c), 0);
    const w = t.ring === LAST_RING ? 1 + children : Math.max(1, children);
    weights.set(t, w);
    return w;
  };
  const unit = (2 * Math.PI) / weigh(root);

  const placed: { t: Tree; parent: Tree | null; angle: number }[] = [{ t: root, parent: null, angle: 0 }];
  const place = (parent: Tree, from: number) => {
    let at = from;
    for (const t of parent.children) {
      const width = weights.get(t)! * unit;
      const last = t.ring === LAST_RING;
      placed.push({ t, parent, angle: at + (last ? unit : width) / 2 });
      place(t, last ? at + unit : at);
      at += width;
    }
  };
  // 第一個人的中心在正上方
  const first = root.children[0];
  if (first) place(root, -Math.PI / 2 - (weights.get(first)! * unit) / 2);

  const ringRadii: number[] = [];
  for (let ring = 1; ring <= LAST_RING; ring++) {
    const angles = placed.filter((p) => p.t.ring === ring).map((p) => p.angle).sort((a, b) => a - b);
    if (!angles.length) break;
    const gap = Math.min(...angles.map((a, i) => (i ? a - angles[i - 1] : a + 2 * Math.PI - angles[angles.length - 1])));
    const needed = gap >= Math.PI ? 0 : NODE_GAP / (2 * Math.sin(gap / 2));
    ringRadii.push(Math.max(needed, ring === 1 ? FIRST_RING : ringRadii[ring - 2] + RING_STEP));
  }

  return {
    nodes: placed.map(({ t, parent, angle }) => {
      const r = t.ring ? ringRadii[t.ring - 1] : 0;
      return { id: t.id, kind: t.kind, x: r * Math.cos(angle), y: r * Math.sin(angle) * stretchY, ring: t.ring, parentId: parent?.id ?? null, department: t.department, count: t.count };
    }),
    edges: placed.flatMap(({ t, parent }) => (parent ? [{ from: parent.id, to: t.id, department: t.department }] : [])),
    unlinked,
    collapsing,
    ringRadii,
  };
}
