import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function Dialog({ title, onClose, children, full }: { title: string; onClose(): void; children: ReactNode; full?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      className={full ? 'dialog full' : 'dialog'}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog-body">
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}

export function Confirm(p: { title: string; text: string; action: string; onYes(): void; onNo(): void }) {
  return (
    <Dialog title={p.title} onClose={p.onNo}>
      <p>{p.text}</p>
      <div className="row">
        <button className="btn outline grow" onClick={p.onNo}>取消</button>
        <button className="btn danger grow" onClick={p.onYes}>{p.action}</button>
      </div>
    </Dialog>
  );
}
