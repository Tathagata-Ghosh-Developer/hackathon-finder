import { useEffect, useRef } from 'react';
import type { Meta } from '../../shared/types.ts';
import { ago, longDate } from '../lib/format.ts';
import { SOURCE_LABEL } from '../lib/labels.ts';
import { Icon } from './Icon.tsx';

export function SourcesDialog({ meta, onClose }: { meta: Meta; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const onCancel = (e: Event) => {
      e.preventDefault();
      onClose();
    };
    d?.addEventListener('cancel', onCancel);
    return () => d?.removeEventListener('cancel', onCancel);
  }, [onClose]);

  return (
    <dialog ref={ref} className="detail sources" aria-labelledby="sources-title" onClick={(e) => e.target === ref.current && onClose()}>
      <div className="detail-inner">
        <header className="detail-head">
          <div>
            <h2 id="sources-title">Where the listings come from</h2>
            <p className="muted">
              Last refresh {ago(meta.generatedAt)} ({longDate(meta.generatedAt)}).
            </p>
          </div>
          <button className="icon-btn detail-close" onClick={onClose} aria-label="Close">
            <Icon name="close" />
          </button>
        </header>
        <p>
          A scheduled job reads each platform's public listings every night around midnight India time, and again whenever the site is updated, drops closed events and dead
          registration links, merges duplicates that appear on more than one platform, and removes listings with scam signals such as
          guaranteed-job promises, pay-to-register wording or requests for bank details. When a platform cannot be reached, its last good listings stay up until it answers again.
        </p>
        <table className="src-table">
          <thead>
            <tr>
              <th scope="col">Platform</th>
              <th scope="col">Listings</th>
              <th scope="col">Last run</th>
            </tr>
          </thead>
          <tbody>
            {meta.sources.map((s) => (
              <tr key={s.source}>
                <th scope="row">{SOURCE_LABEL[s.source]}</th>
                <td className="mono">{s.count}</td>
                <td>{s.ok ? <span className="ok">Fresh</span> : <span className="warn">{s.stale ? 'Kept from last run' : 'Unavailable'}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </dialog>
  );
}
