import { expect, it } from 'vitest';
import { me, person, relation } from '../test/factory';
import { layoutMap, NODE_GAP, type MapLayout } from './layout';
import type { Person, Relation } from './types';

const none: ReadonlySet<string> = new Set();
const run = (people: Person[], relations: Relation[], p: Partial<Parameters<typeof layoutMap>[0]> = {}) =>
  layoutMap({ people: [me(), ...people], relations, expanded: none, stretchY: 1, ...p });
const knows = (id: string, createdAt = 1) => relation('colleague', 'me', id, { createdAt });
const node = (l: MapLayout, id: string) => l.nodes.find((n) => n.id === id)!;
const ids = (l: MapLayout) => l.nodes.map((n) => n.id).sort();

/** 固定種子，每次結果相同。 */
function random(n: number) {
  let s = 7;
  const next = (max: number) => (s = (s * 48271) % 2147483647) % max;
  const people = Array.from({ length: n }, (_, i) => person(`p${i}`, { department: ['採購部', '研發部', '業務部', '廠務部', ''][next(5)], createdAt: i }));
  const relations = people.flatMap((p, i) => [relation('colleague', i < 5 || next(3) === 0 ? 'me' : `p${next(i)}`, p.id, { createdAt: i }), ...(next(4) ? [] : [relation('friend', p.id, `p${next(n)}`, { createdAt: n + i })])]);
  return { people, relations };
}

it('只有我時，只有一個節點在 (0,0)', () => {
  expect(run([], [])).toMatchObject({ nodes: [{ id: 'me', kind: 'me', x: 0, y: 0, ring: 0, parentId: null }], edges: [], unlinked: [] });
});

it('直接認識的人在第 1 圈，他的上司在第 2 圈且掛在他下面', () => {
  const l = run([person('ming'), person('wang', { department: '採購部' })], [knows('ming'), relation('boss', 'wang', 'ming')]);
  expect(node(l, 'ming')).toMatchObject({ kind: 'person', ring: 1, parentId: 'me' });
  expect(node(l, 'wang')).toMatchObject({ ring: 2, parentId: 'ming' });
  expect(l.edges).toContainEqual({ from: 'ming', to: 'wang', department: '採購部' });
  expect(l.ringRadii).toHaveLength(2);
});

it('第一個人在正上方', () => {
  const n = node(run([person('ming'), person('li'), person('mei')], [knows('ming'), knows('li'), knows('mei')]), 'li');
  expect(n.x).toBeCloseTo(0);
  expect(n.y).toBeLessThan(0);
});

it('有兩個上層候選時，掛在最早建立的關係下', () => {
  const l = run([person('a'), person('b'), person('c')], [knows('a'), knows('b'), relation('friend', 'a', 'c', { createdAt: 9 }), relation('friend', 'c', 'b', { createdAt: 3 })]);
  expect(node(l, 'c').parentId).toBe('b');
});

it('距離超過 4 步的人放在第 4 圈', () => {
  const chain = ['a', 'b', 'c', 'd', 'e', 'f'];
  const l = run(chain.map((x) => person(x)), [knows('a'), ...chain.slice(1).map((x, i) => relation('friend', chain[i], x))]);
  expect(chain.map((x) => node(l, x).ring)).toEqual([1, 2, 3, 4, 4, 4]);
});

it('同部門的第 1 圈人物角度相鄰', () => {
  const depts = ['採購部', '研發部', '採購部', '業務部', '研發部', '採購部'];
  const l = run(depts.map((department, i) => person(`p${i}`, { department, createdAt: i })), depts.map((_, i) => knows(`p${i}`)));
  const around = l.nodes.filter((n) => n.ring === 1).sort((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x)).map((n) => n.department);
  expect(around.filter((d, i) => d !== around[(i + 1) % around.length])).toHaveLength(3);
});

it.each([3, 30, 100, 500])('%i 人時，任兩個節點都不重疊', (n) => {
  for (const stretchY of [1, 1.25]) {
    const { nodes } = run(random(n).people, random(n).relations, { collapseAbove: Infinity, stretchY });
    expect(nodes).toHaveLength(n + 1);
    let min = Infinity;
    for (let i = 0; i < nodes.length; i++) for (let k = 0; k < i; k++) min = Math.min(min, Math.hypot(nodes[i].x - nodes[k].x, nodes[i].y - nodes[k].y));
    expect(min).toBeGreaterThanOrEqual(NODE_GAP - 1e-6);
  }
});

it('資料順序不同，位置也一樣', () => {
  const { people, relations } = random(80);
  const place = (l: MapLayout) => [...l.nodes].sort((a, b) => a.id.localeCompare(b.id));
  expect(place(run([...people].reverse(), [...relations].reverse(), { collapseAbove: Infinity }))).toEqual(place(run(people, relations, { collapseAbove: Infinity })));
});

const crowd = () => {
  const people = Array.from({ length: 31 }, (_, i) => person(`p${i}`, { department: i < 20 ? '採購部' : i < 30 ? '' : '業務部', createdAt: i }));
  // p19 是透過 p0 認識的，算在 p0 的部門裡
  return { people, relations: people.map((p, i) => (i === 19 ? relation('boss', p.id, 'p0') : knows(p.id))) };
};
it('30 人以內不收合；31 人時收成部門泡泡，人數含外圈；只有一個人的部門直接顯示', () => {
  const { people, relations } = crowd();
  expect(run(people.slice(0, 30), relations.slice(0, 30)).nodes).toHaveLength(31);
  const l = run(people, relations);
  expect(ids(l)).toEqual(['group:', 'group:採購部', 'me', 'p30']);
  expect(node(l, 'group:採購部')).toMatchObject({ kind: 'group', ring: 1, count: 20, department: '採購部', parentId: 'me' });
  expect(node(l, 'group:')).toMatchObject({ count: 10, department: '' });
});
it('展開的部門顯示個別人物和外圈', () => {
  const { people, relations } = crowd();
  const l = run(people, relations, { expanded: new Set(['採購部']) });
  expect(l.nodes).toHaveLength(1 + 20 + 1 + 1);
  expect(node(l, 'p19')).toMatchObject({ ring: 2, parentId: 'p0' });
});

it('沒有路徑到我的人進入 unlinked，不出現在地圖上', () => {
  const l = run([person('ming'), person('a', { createdAt: 2 }), person('b', { createdAt: 1 })], [knows('ming'), relation('friend', 'a', 'b')]);
  expect(ids(l)).toEqual(['me', 'ming']);
  expect(l.unlinked).toEqual(['b', 'a']);
});
it('已刪除的人和關係都不算；只透過他認識的人進入 unlinked', () => {
  const l = run([person('ming', { deletedAt: 1 }), person('wang'), person('li')], [knows('ming'), relation('boss', 'wang', 'ming'), { ...knows('li'), deletedAt: 1 }]);
  expect(ids(l)).toEqual(['me']);
  expect(l.unlinked).toEqual(['li', 'wang']);
});
it('已合併的人，關係算在合併後的人身上', () => {
  const l = run([person('unk', { deletedAt: 1, mergedInto: 'ming' }), person('ming')], [knows('unk')]);
  expect(ids(l)).toEqual(['me', 'ming']);
  expect(l.unlinked).toEqual([]);
});
it('500 人的排列少於 50ms', () => {
  const { people, relations } = random(500);
  run(people, relations, { collapseAbove: Infinity });
  const t0 = performance.now();
  run(people, relations, { collapseAbove: Infinity });
  expect(performance.now() - t0).toBeLessThan(50);
});
