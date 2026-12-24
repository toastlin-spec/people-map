import { useCallback, useEffect, useRef, type RefObject } from 'react';

/** 地圖原點相對於畫面中央的位置，和縮放倍率。 */
export interface View {
  x: number;
  y: number;
  k: number;
}
const MIN = 0.2;
const MAX = 3;
/** 移動超過這個距離才算拖曳，否則是點擊。 */
const SLOP = 8;
const clamp = (k: number) => Math.min(MAX, Math.max(MIN, k));

interface Point {
  x: number;
  y: number;
}

/** 拖曳人物；dx、dy 是從按下到現在的距離，已換算成地圖座標。 */
export interface NodeDrag {
  move(id: string, dx: number, dy: number): void;
  drop(id: string, dx: number, dy: number): void;
  cancel(): void;
}

/** 按住有 data-person 的節點拖曳是移動那個人，按住其他地方是移動地圖。拖曳、雙指與滾輪縮放。直接改 transform，不經過 React，人多時才順暢。 */
export function usePanZoom(box: RefObject<HTMLElement | null>, world: RefObject<HTMLElement | null>, initial: View, onNode: RefObject<NodeDrag>) {
  const view = useRef(initial);
  const dragged = useRef(false);
  /** 使用者自己移動過，之後就不再自動調整。 */
  const touched = useRef(false);

  const settling = useRef(0);
  const show = useCallback((v: View, moving = false) => {
    view.current = v;
    const s = world.current?.style;
    if (!s) return;
    s.transform = `translate(${v.x}px, ${v.y}px) scale(${v.k})`;
    // 縮小時文字少縮一點，仍讀得到。所有文字都要重新排版，人多時很慢，所以停下來才調整
    const label = () => s.setProperty('--label', String(Math.min(1.25, Math.max(1, 0.87 / v.k))));
    clearTimeout(settling.current);
    if (moving) settling.current = window.setTimeout(label, 150);
    else label();
  }, [world]);

  useEffect(() => {
    /** 正被按住的人。 */
    let held: string | null = null;
    const el = box.current!;
    const pointers = new Map<number, Point>();
    let start = { view: view.current, mid: { x: 0, y: 0 }, spread: 0 };

    const at = (e: MouseEvent): Point => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 };
    };
    const gesture = () => {
      const [a, b = a] = [...pointers.values()];
      return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, spread: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    const restart = () => {
      if (pointers.size) start = { view: view.current, ...gesture() };
    };
    /** 讓原本在 from 的點，縮放成 k 之後落在 to。 */
    const move = (v: View, from: Point, to: Point, k: number) => {
      touched.current = true;
      show({ k, x: to.x - ((from.x - v.x) * k) / v.k, y: to.y - ((from.y - v.y) * k) / v.k }, true);
    };

    const moved = (): [number, number] => {
      const { mid } = gesture();
      return [(mid.x - start.mid.x) / view.current.k, (mid.y - start.mid.y) / view.current.k];
    };

    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      if (!pointers.size) {
        dragged.current = false;
        held = (e.target as Element).closest<HTMLElement>('[data-person]')?.dataset.person ?? null;
      }
      pointers.set(e.pointerId, at(e));
      if (pointers.size > 1) {
        if (held && dragged.current) onNode.current.cancel();
        held = null;
        dragged.current = true;
      }
      restart();
    };
    const drag = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, at(e));
      const now = gesture();
      if (!dragged.current) {
        if (Math.hypot(now.mid.x - start.mid.x, now.mid.y - start.mid.y) <= SLOP) return;
        dragged.current = true;
        el.setPointerCapture(e.pointerId);
      }
      if (held) {
        touched.current = true;
        onNode.current.move(held, ...moved());
        return;
      }
      move(start.view, start.mid, now.mid, start.spread ? clamp((start.view.k * now.spread) / start.spread) : start.view.k);
    };
    const up = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      if (held && dragged.current) {
        if (e.type === 'pointerup') onNode.current.drop(held, ...moved());
        else onNode.current.cancel();
      }
      held = null;
      pointers.delete(e.pointerId);
      restart();
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (held && dragged.current) return;
      const v = view.current;
      move(v, at(e), at(e), clamp(v.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))));
    };
    /** 拖曳結束時的點擊不算；鍵盤觸發的點擊 detail 為 0，不受影響。 */
    const click = (e: MouseEvent) => {
      if (!dragged.current || !e.detail) return;
      e.stopPropagation();
      e.preventDefault();
    };

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', drag);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('click', click, true);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', drag);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('click', click, true);
    };
  }, [box, show, onNode]);

  return { view, touched, show };
}
