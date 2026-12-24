import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatMoment } from '../domain/dates';
import { layoutMap, type MapNode } from '../domain/layout';
import { displayName, resolveId } from '../domain/names';
import { recordsOf } from '../domain/records';
import { relationsOf } from '../domain/relations';
import { openCounts } from '../domain/tasks';
import { ME, type Id } from '../domain/types';
import { useData } from './data';
import { Avatar, deptStyle } from './parts/Avatar';
import { Icon } from './parts/Icon';
import { jobOf } from './parts/PersonRow';
import { go } from './route';
import { usePanZoom, type View } from './usePanZoom';

const groupName = (department: string) => department || '未分部門';

/** 看完人物卡回來時，維持原本的位置、選取和展開的部門。 */
const kept: { view: View | null; nodes: string; selected: Id | null; expanded: ReadonlySet<string> } = {
  view: null, nodes: '', selected: null, expanded: new Set(),
};

/** 剛好看得到第 1、2 圈的倍率。 */
function fitted(nodes: MapNode[], width: number, height: number): View {
  const near = nodes.filter((n) => n.ring <= 2);
  const x = Math.max(...near.map((n) => Math.abs(n.x))) + 52;
  const y = Math.max(...near.map((n) => Math.abs(n.y))) + 66;
  return { x: 0, y: 0, k: Math.max(0.6, Math.min(1, width / 2 / x, height / 2 / y)) };
}

export function MapScreen({ wide, personId }: { wide: boolean; personId: Id | null }) {
  const { people, relations, tasks, colors } = useData();
  const [expanded, setExpanded] = useState(kept.expanded);
  const [tapped, setTapped] = useState(kept.selected);

  const layout = useMemo(
    () => layoutMap({ people: [...people.values()], relations, expanded, stretchY: wide ? 1 : 1.25 }),
    [people, relations, expanded, wide],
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

  const box = useRef<HTMLElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const cardBox = useRef<HTMLDivElement>(null);
  const { view, touched, show } = usePanZoom(box, world, kept.view ?? { x: 0, y: 0, k: 1 });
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
    const over = b.getBoundingClientRect().top + b.clientHeight / 2 + v.y + (n.y + 66) * v.k - card.getBoundingClientRect().top;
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
      <div className="map-area">
        <section className="map" ref={box} aria-label="關係圖" onClick={(e) => { if (!(e.target as Element).closest('button')) clear(); }}>
          <div className="map-world" ref={world}>
            <svg aria-hidden="true" width="1" height="1">
              {layout.ringRadii.map((r) => <ellipse key={r} rx={r} ry={r * (wide ? 1 : 1.25)} />)}
              {layout.edges.map((e) => {
                const [a, b] = [at.get(e.from)!, at.get(e.to)!];
                const on = !path || (path.has(e.from) && path.has(e.to)) || e.from === selected || e.to === selected;
                return <line key={e.to} x1={a.x} y1={a.y} x2={b.x} y2={b.y} style={color(e.department)} opacity={on ? 1 : 0.12} />;
              })}
              {selected && cross.map((n) => <line key={n.id} className="cross" x1={at.get(selected)!.x} y1={at.get(selected)!.y} x2={n.x} y2={n.y} />)}
            </svg>
            {layout.nodes.map((n) => {
              const count = badges.get(n.id) ?? 0;
              const name = n.kind === 'group' ? groupName(n.department) : displayName(n.id, people);
              const size = n.kind === 'me' ? 72 : n.kind === 'group' ? 64 : n.ring === 1 ? 48 : 44;
              const label = n.kind === 'me' ? (name === '我' ? '我' : `我，${name}`) : n.kind === 'group' ? `${name}，${n.count} 人` : count ? `${name}，${count} 件未完成` : name;
              return (
                <button
                  key={n.id}
                  className={`node ${n.kind}`}
                  style={{ ...color(n.department), left: n.x, top: n.y - size / 2, opacity: !lit || lit.has(n.id) ? 1 : 0.25 }}
                  aria-label={label}
                  aria-pressed={n.kind === 'person' ? n.id === selected : undefined}
                  onClick={() => pick(n)}
                  onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) reveal(n); }}
                >
                  {n.kind === 'group' ? <span className="bubble">{n.count}</span> : <Avatar person={people.get(n.id)!} size={size} />}
                  {n.kind !== 'me' && <span className="node-name">{name}</span>}
                  {n.kind === 'person' && n.department && <span className="node-dept">{n.department}</span>}
                  {n.kind === 'person' && count > 0 && <span className="badge">{count}</span>}
                </button>
              );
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
            {!selected && <p className="map-hint">點一個人，看他和誰有關係</p>}
            {!(selected && !wide) && <button className="btn outline map-home" onClick={fit}>回到我</button>}
          </>
        )}
        {selected && !wide && <div ref={cardBox} className="small-card-box"><SmallCard id={selected} count={badges.get(selected) ?? 0} /></div>}
      </div>
      {!!layout.unlinked.length && (
        <section className="unlinked" aria-label="未連結">
          <h2>未連結</h2>
          <ul>
            {layout.unlinked.map((id) => (
              <li key={id}><a href={`#person-${id}`}><Avatar person={people.get(id)!} size={36} />{displayName(id, people)}</a></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function SmallCard({ id, count }: { id: Id; count: number }) {
  const { people, records, today } = useData();
  const last = useMemo(() => recordsOf(id, records, people)[0], [id, records, people]);
  const text = last && (last.content || (last.photoIds.length ? '留下了相片' : '交辦了事情'));
  return (
    <section className="small-card" aria-label="人物小卡">
      <p><strong>{displayName(id, people)}</strong> <span>{jobOf(people.get(id)!)}</span></p>
      <p className="small-last">{last ? `${formatMoment(last.occurredAt, today)}　${text}` : '還沒有往來記錄'}</p>
      {count > 0 && <p>{count} 件還沒完成</p>}
      <a className="btn" href={`#person-${id}`}>打開人物卡</a>
    </section>
  );
}
