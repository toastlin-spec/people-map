import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { clearPlaces, movePerson } from '../data/repo';
import { formatMoment } from '../domain/dates';
import { carried, layoutMap, type MapNode, type Point } from '../domain/layout';
import { displayName, resolveId, underName } from '../domain/names';
import { recordsOf } from '../domain/records';
import { relationsOf } from '../domain/relations';
import { openCounts } from '../domain/tasks';
import { ME, type Id } from '../domain/types';
import { useData } from './data';
import { Avatar, deptStyle } from './parts/Avatar';
import { Confirm } from './parts/Dialog';
import { Icon } from './parts/Icon';
import { InstallHint } from './parts/InstallHint';
import { aboutOf } from './parts/PersonRow';
import { SyncBanner } from './parts/SyncBanner';
import { WeekBanner } from './parts/WeekBanner';
import { go } from './route';
import { usePanZoom, type NodeDrag, type View } from './usePanZoom';

const groupName = (department: string) => department || '未分部門';

/** 看完人物卡回來時，維持原本的位置、選取和展開的部門。 */
const kept: { view: View | null; nodes: string; selected: Id | null; expanded: ReadonlySet<string> } = {
  view: null, nodes: '', selected: null, expanded: new Set(),
};

/** 下方按鈕和提示文字的高度。 */
const TOOLS = 78;

/** 剛好看得到第 1、2 圈，而且不被下方的按鈕蓋住。 */
function fitted(nodes: MapNode[], width: number, height: number): View {
  const near = nodes.filter((n) => n.ring <= 2);
  const x = Math.max(...near.map((n) => Math.abs(n.x))) + 52;
  const top = Math.max(...near.map((n) => -n.y)) + 36;
  const bottom = Math.max(...near.map((n) => n.y)) + 70;
  const k = Math.max(0.6, Math.min(1, width / 2 / x, (height - TOOLS) / (top + bottom)));
  // 「我」盡量留在正中央，下面放不下時才往上移
  return { x: 0, y: Math.min(0, Math.max(top * k - height / 2, height / 2 - TOOLS - bottom * k)), k };
}

export function MapScreen({ wide, personId }: { wide: boolean; personId: Id | null }) {
  const { people, relations, tasks, colors, places } = useData();
  const stretchY = wide ? 1 : 1.25;
  const [expanded, setExpanded] = useState(kept.expanded);
  const [tapped, setTapped] = useState(kept.selected);

  const layout = useMemo(
    () => layoutMap({ people: [...people.values()], relations, expanded, stretchY, places }),
    [people, relations, expanded, stretchY, places],
  );
  const at = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  const badges = useMemo(() => openCounts(tasks, people), [tasks, people]);

  const wanted = wide ? personId && resolveId(personId, people) : tapped;
  const selected = wanted && wanted !== ME && at.has(wanted) ? wanted : null;

  // 亮起：自己、有關係的人，以及一路連回「我」的人
  const { lit, path } = useMemo(() => {
    if (!selected) return { lit: null, path: null };
    const way = new Set<string>();
    for (let id: string | null = selected; id; id = at.get(id)!.parentId) way.add(id);
    return { path: way, lit: new Set([...way, ...relationsOf(selected, relations, people).map((r) => r.otherId)]) };
  }, [selected, at, relations, people]);
  const cross = useMemo(() => {
    if (!selected) return [];
    const me = at.get(selected)!;
    return [...new Set(relationsOf(selected, relations, people).map((r) => r.otherId))]
      .map((id) => at.get(id))
      .filter((n): n is MapNode => !!n && n.id !== me.parentId && n.parentId !== me.id);
  }, [selected, at, relations, people]);

  const [drag, setDrag] = useState<{ id: Id; to: Point; dropped: boolean } | null>(null);
  /** 剛移動的人和原本的位置，用來復原。 */
  const [moved, setMoved] = useState<{ id: Id; before: Point | null } | null>(null);
  const [resetting, setResetting] = useState(false);
  const live = useMemo(() => drag && at.has(drag.id) ? carried(layout, drag.id, drag.to, stretchY) : null, [drag, layout, at, stretchY]);
  const pos = (id: string): Point => live?.get(id) ?? at.get(id)!;
  // 存好的位置讀回來後，才放掉拖曳中的位置，圓圈不會閃回原處
  useEffect(() => setDrag((d) => (d?.dropped ? null : d)), [places]);
  useEffect(() => {
    if (!moved) return;
    const timer = setTimeout(() => setMoved(null), 8000);
    return () => clearTimeout(timer);
  }, [moved]);
  const target = (id: Id, dx: number, dy: number): Point => ({ x: at.get(id)!.x + dx, y: at.get(id)!.y + dy });
  const onNode = useRef<NodeDrag>(null!);
  onNode.current = {
    move: (id, dx, dy) => {
      if (!at.has(id)) return;
      setTapped(null);
      setMoved(null);
      setDrag({ id, to: target(id, dx, dy), dropped: false });
    },
    drop: (id, dx, dy) => {
      if (!at.has(id)) return setDrag(null);
      const to = target(id, dx, dy);
      const old = places.get(id);
      setDrag({ id, to, dropped: true });
      movePerson(id, { x: to.x, y: to.y / stretchY })
        .then(() => setMoved({ id, before: old ? { x: old.x, y: old.y } : null }))
        .catch(() => setDrag(null));
    },
    cancel: () => setDrag(null),
  };
  const undo = () => {
    setMoved(null);
    if (moved) void movePerson(moved.id, moved.before);
  };
  const movedCount = [...places.keys()].filter((id) => people.get(id) && !people.get(id)!.deletedAt).length;

  const box = useRef<HTMLElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const cardBox = useRef<HTMLDivElement>(null);
  const { view, touched, show } = usePanZoom(box, world, kept.view ?? { x: 0, y: 0, k: 1 }, onNode);
  const fit = useCallback(() => {
    const b = box.current!;
    touched.current = false;
    show(fitted(layout.nodes, b.clientWidth, b.clientHeight));
  }, [layout, show, touched]);

  const ids = useMemo(() => layout.nodes.map((n) => n.id).sort().join(), [layout]);
  const latestFit = useRef(fit);
  latestFit.current = fit;
  useLayoutEffect(() => {
    if (kept.view && kept.nodes === ids) {
      touched.current = true;
      show(kept.view);
    } else fit();
    kept.nodes = ids;
  }, [ids]);
  useEffect(() => {
    const o = new ResizeObserver(() => { if (!touched.current) latestFit.current(); });
    o.observe(box.current!);
    return () => o.disconnect();
  }, [touched]);
  useEffect(() => () => { kept.view = view.current; }, [view]);
  useEffect(() => { kept.selected = tapped; kept.expanded = expanded; }, [tapped, expanded]);

  // 小卡出現後，若蓋住選到的人，就把地圖往上移
  useEffect(() => {
    const [n, card, b, v] = [selected && at.get(selected), cardBox.current, box.current!, view.current];
    if (!n || !card) return;
    const over = b.getBoundingClientRect().top + b.clientHeight / 2 + v.y + (n.y + 70) * v.k - card.getBoundingClientRect().top;
    if (over > 0) show({ ...v, y: v.y - over });
  }, [selected]);

  /** 用鍵盤選到畫面外的人時，移到中央。 */
  const reveal = (n: MapNode) => {
    const [b, v] = [box.current!, view.current];
    if (Math.abs(n.x * v.k + v.x) > b.clientWidth / 2 - 40 || Math.abs(n.y * v.k + v.y) > b.clientHeight / 2 - 60) {
      show({ ...v, x: -n.x * v.k, y: -n.y * v.k });
    }
  };
  const pick = (n: MapNode) => {
    if (n.kind === 'me') go('#edit-me');
    else if (n.kind === 'group') setExpanded(new Set([...expanded, n.department]));
    else if (wide) go(`#person-${n.id}`);
    else setTapped(n.id === tapped ? null : n.id);
  };
  const act = useRef({ pick, reveal });
  act.current = { pick, reveal };
  const clear = () => (wide ? personId && go('#map') : setTapped(null));

  const color = (department: string) => deptStyle(colors.get(department) ?? colors.get('')!);
  const alone = layout.nodes.length === 1;
  const open = layout.collapsing ? [...expanded].filter((d) => layout.nodes.some((n) => n.ring === 1 && n.department === d)) : [];

  return (
    <div className="map-screen">
      <header className="page-head">
        <h1>人脈地圖</h1>
        <a className="btn plain" href="#new-person"><Icon name="plus" size={20} />新增人物</a>
      </header>
      <InstallHint />
      <SyncBanner />
      <WeekBanner />
      <div className="map-area">
        <section className="map" ref={box} aria-label="關係圖" onClick={(e) => { if (!(e.target as Element).closest('button')) clear(); }}>
          <div className="map-world" ref={world}>
            <svg aria-hidden="true" width="1" height="1">
              {layout.ringRadii.map((r) => <ellipse key={r} rx={r} ry={r * stretchY} />)}
              {layout.edges.map((e) => {
                const [a, b] = [pos(e.from), pos(e.to)];
                const on = !path || (path.has(e.from) && path.has(e.to)) || e.from === selected || e.to === selected;
                return <line key={e.to} x1={a.x} y1={a.y} x2={b.x} y2={b.y} style={color(e.department)} opacity={on ? 1 : 0.12} />;
              })}
              {selected && cross.map((n) => <line key={n.id} className="cross" x1={pos(selected).x} y1={pos(selected).y} x2={pos(n.id).x} y2={pos(n.id).y} />)}
            </svg>
            {layout.nodes.map((n) => {
              const { x, y } = live?.get(n.id) ?? n;
              return <NodeButton key={n.id} n={n} x={x} y={y} faded={!!lit && !lit.has(n.id)} pressed={n.id === selected} held={drag?.id === n.id} count={badges.get(n.id) ?? 0} act={act} />;
            })}
          </div>
        </section>
        {!!open.length && (
          <div className="map-chips">
            {open.map((d) => (
              <button key={d} className="chip" style={color(d)} aria-label={`收合${groupName(d)}`} onClick={() => setExpanded(new Set([...expanded].filter((x) => x !== d)))}>
                {groupName(d)}<Icon name="x" size={18} width={2.5} />
              </button>
            ))}
          </div>
        )}
        {alone ? (
          <p className="map-start">按麥克風記下第一個人</p>
        ) : (
          <>
            {moved ? (
              <p className="map-moved" role="status">已移動<button className="btn plain" onClick={undo}>復原</button></p>
            ) : !selected && !drag && !movedCount && <p className="map-hint">點圓圈看最近的互動<br />拖曳圓圈可以換位置</p>}
            {!(selected && !wide) && (
              <div className="map-tools">
                <button className="btn outline" onClick={fit}>回到我</button>
                {movedCount > 0 && <button className="btn outline" onClick={() => setResetting(true)}>自動排列</button>}
              </div>
            )}
          </>
        )}
        {selected && !wide && <div ref={cardBox} className="small-card-box"><SmallCard id={selected} count={badges.get(selected) ?? 0} /></div>}
      </div>
      {resetting && (
        <Confirm
          title="恢復自動排列？"
          text={`你移動過的 ${movedCount} 個人會回到自動排列的位置。`}
          action="恢復"
          onYes={() => { setResetting(false); setMoved(null); void clearPlaces(); }}
          onNo={() => setResetting(false)}
        />
      )}
      {!!layout.unlinked.length && (
        <section className="unlinked" aria-label="未連結">
          <h2>未連結</h2>
          <ul>
            {layout.unlinked.map((id) => (
              <li key={id}><a href={`#person-${id}`}><Avatar person={people.get(id)!} size={52} />{displayName(id, people)}</a></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** 拖曳時每一格畫面都會更新位置，所以沒有移動的人不重畫。 */
const NodeButton = memo(function NodeButton({ n, x, y, faded, pressed, held, count, act }: {
  n: MapNode; x: number; y: number; faded: boolean; pressed: boolean; held: boolean; count: number;
  act: RefObject<{ pick(n: MapNode): void; reveal(n: MapNode): void }>;
}) {
  const { people, colors } = useData();
  const p = people.get(n.id);
  const name = n.kind === 'group' ? groupName(n.department) : displayName(n.id, people);
  const size = n.kind === 'me' ? 72 : n.kind === 'group' ? 64 : 56;
  const label = n.kind === 'me' ? (name === '我' ? '我' : `我，${name}`)
    : n.kind === 'group' ? `${name}，${n.count} 人`
    : [name, p!.title !== name && p!.title, count && `${count} 件未完成`].filter(Boolean).join('，');
  // 圓圈是照片時，職務改放在姓名下面
  const under = p && underName(p);
  return (
    <button
      className={`node ${n.kind} ${held ? 'held' : ''}`}
      style={{ ...deptStyle(colors.get(n.department) ?? colors.get('')!), left: x, top: y - size / 2, opacity: faded ? 0.25 : 1 }}
      aria-label={label}
      aria-pressed={n.kind === 'person' ? pressed : undefined}
      data-person={n.kind === 'person' ? n.id : undefined}
      onClick={() => act.current.pick(n)}
      onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) act.current.reveal(n); }}
    >
      {n.kind === 'group' ? <span className="bubble">{n.count}</span> : <Avatar person={p!} size={size} />}
      {n.kind !== 'me' && <span className="node-name">{name}</span>}
      {n.kind === 'person' && under && <span className="node-dept">{under}</span>}
      {n.kind === 'person' && count > 0 && <span className="badge">{count}</span>}
    </button>
  );
});

const RECENT = 3;

function SmallCard({ id, count }: { id: Id; count: number }) {
  const { people, records, today } = useData();
  const all = useMemo(() => recordsOf(id, records, people), [id, records, people]);
  return (
    <section className="small-card" aria-label="人物小卡">
      <p><strong>{displayName(id, people)}</strong> <span>{aboutOf(people.get(id)!)}</span></p>
      {all.length ? (
        <ul>
          {all.slice(0, RECENT).map((r) => (
            <li key={r.id}>
              <a href={`#record-${r.id}`}>
                <b>{formatMoment(r.occurredAt, today)}</b>
                <span className="small-text">{r.content || (r.photoIds.length ? '留下了相片' : '只有待辦')}</span>
              </a>
            </li>
          ))}
        </ul>
      ) : <p>還沒有往來記錄</p>}
      {all.length > RECENT && <p><span>還有 {all.length - RECENT} 次更早的互動</span></p>}
      {count > 0 && <p>{count} 件還沒完成</p>}
      <div className="row">
        <button className="btn grow" onClick={() => go(`#talk-${id}`)}><Icon name="plus" size={20} width={2.5} />新增對話</button>
        <a className="btn outline grow" href={`#person-${id}`}>打開人物卡</a>
      </div>
    </section>
  );
}
