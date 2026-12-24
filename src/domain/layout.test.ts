import { expect, it } from 'vitest';
import { me, person, relation } from '../test/factory';
import { carried, layoutMap, NODE_GAP, type MapLayout } from './layout';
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

const closest = ({ nodes }: MapLayout) => {
  let min = Infinity;
  for (let i = 0; i < nodes.length; i++) for (let k = 0; k < i; k++) min = Math.min(min, Math.hypot(nodes[i].x - nodes[k].x, nodes[i].y - nodes[k].y));
  return min;
};
const spot = (id: string, x: number, y: number, updatedAt = 1): [string, { x: number; y: number; updatedAt: number }] => [id, { x, y, updatedAt }];
const trio = { people: [person('ming'), person('wang'), person('li')], relations: [knows('ming'), knows('li', 2), relation('boss', 'wang', 'ming')] };

it('手動移動過的人放在指定位置，其他人不動；直式畫面只拉長上下', () => {
  const [before, after] = [run(trio.people, trio.relations), run(trio.people, trio.relations, { places: new Map([spot('li', 60, 400)]) })];
  expect(node(after, 'li')).toMatchObject({ x: 60, y: 400, placed: true });
  expect(node(after, 'ming')).toEqual(node(before, 'ming'));
  expect(node(run(trio.people, trio.relations, { places: new Map([spot('li', 60, 400)]), stretchY: 1.25 }), 'li')).toMatchObject({ x: 60, y: 500 });
});
it('外圈的人跟著上層走，仍然在他的外側；自己移動過的人不跟著走', () => {
  // ming 原本在正上方，移到右邊 300 的地方；wang 原本在他外側 110
  const l = run(trio.people, trio.relations, { places: new Map([spot('ming', 300, 0)]) });
  expect(node(l, 'wang').x).toBeCloseTo(410);
  expect(node(l, 'wang').y).toBeCloseTo(0);
  const both = run(trio.people, trio.relations, { places: new Map([spot('ming', 300, 0), spot('wang', -300, 0)]) });
  expect(node(both, 'wang')).toMatchObject({ x: -300, y: 0 });
});
it('移到別人身上時，最後移動的人留在原處，其他人讓開；移到「我」身上時會讓到旁邊', () => {
  const l = run(trio.people, trio.relations, { places: new Map([spot('li', 200, 0, 1), spot('ming', 210, 0, 2)]) });
  expect(node(l, 'ming')).toMatchObject({ x: 210, y: 0 });
  expect(closest(l)).toBeGreaterThanOrEqual(NODE_GAP - 1e-6);
  const onMe = run(trio.people, trio.relations, { places: new Map([spot('ming', 0, 0)]) });
  expect(node(onMe, 'me')).toMatchObject({ x: 0, y: 0 });
  expect(closest(onMe)).toBeGreaterThanOrEqual(NODE_GAP - 1e-6);
});
it('500 人中移動了 40 人，仍不重疊，也少於 50ms', () => {
  const { people, relations } = random(500);
  const places = new Map(Array.from({ length: 40 }, (_, i) => spot(`p${i * 7}`, (i % 8) * 60 - 200, Math.floor(i / 8) * 60 - 150, i)));
  const go = () => run(people, relations, { collapseAbove: Infinity, places });
  go();
  const t0 = performance.now();
  const l = go();
  expect(performance.now() - t0).toBeLessThan(50);
  expect(l.nodes).toHaveLength(501);
  expect(l.nodes.filter((n) => n.placed)).toHaveLength(40);
  expect(closest(l)).toBeGreaterThanOrEqual(NODE_GAP - 1e-6);
});
it('拖曳途中：被拖的人在手指下，外圈的人跟著走，放開後位置相同', () => {
  const l = run(trio.people, trio.relations, { stretchY: 1.25 });
  const moving = carried(l, 'ming', { x: 300, y: 100 }, 1.25);
  expect([...moving.keys()]).toEqual(['ming', 'wang']);
  expect(moving.get('ming')).toEqual({ x: 300, y: 100 });
  const dropped = run(trio.people, trio.relations, { stretchY: 1.25, places: new Map([spot('ming', 300, 80)]) });
  expect(moving.get('wang')!.x).toBeCloseTo(node(dropped, 'wang').x);
  expect(moving.get('wang')!.y).toBeCloseTo(node(dropped, 'wang').y);
});
