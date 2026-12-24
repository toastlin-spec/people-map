import { useState } from 'react';
import { usePhotoUrl } from '../../data/photos';
import type { Id } from '../../domain/types';
import { Dialog } from './Dialog';

function Full({ id }: { id: Id }) {
  const url = usePhotoUrl(id, 'full');
  return url ? <img className="photo-full" src={url} alt="相片" /> : <p className="muted">這張相片還沒下載到這台裝置</p>;
}

export function PhotoThumb({ id }: { id: Id }) {
  const url = usePhotoUrl(id, 'thumb');
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="thumb" aria-label="放大相片" onClick={() => setOpen(true)}>{url ? <img src={url} alt="" /> : '還沒下載'}</button>
      {open && (
        <Dialog title="相片" full onClose={() => setOpen(false)}>
          <Full id={id} />
          <button className="btn outline" onClick={() => setOpen(false)}>關閉</button>
        </Dialog>
      )}
    </>
  );
}
