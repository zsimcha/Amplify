import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Card, Feedback, Loading, Pill } from './adminUi';
import { STATUS_TONE, formatDate, rpcMessage } from './adminUtils';

const STATUSES = ['pending', 'reviewing', 'approved', 'declined'];

// Organizations members asked to add. Approving here only records the
// decision; adding a partner to the site is still a content change.
const RequestsTab = () => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    (async () => {
      const { data, error: loadError } = await supabase
        .from('cause_requests')
        .select('id, org_name, org_url, note, status, created_at')
        .order('created_at', { ascending: false });
      if (loadError) { setError(true); return; }
      setRows(data || []);
    })();
  }, []);

  const setStatus = async (id, status) => {
    setFeedback(null);
    const { error: saveError } = await supabase.rpc('admin_set_cause_request_status', { p_request_id: id, p_status: status });
    if (saveError) { setFeedback({ kind: 'error', text: rpcMessage(saveError, 'Could not update that request.') }); return; }
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
  };

  if (error) return <p className="text-sm text-red-600 font-medium">Could not load requests. Refresh to try again.</p>;
  if (!rows) return <Loading />;

  return (
    <Card title={`Organization requests (${rows.length})`}>
      <Feedback feedback={feedback} />
      {rows.length === 0 ? (
        <p className="text-sm text-slate-500 font-medium py-4">No requests yet.</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.id} className="py-3 flex items-start justify-between gap-4 flex-wrap">
              <div className="min-w-0 text-sm">
                <p className="font-bold text-slate-800">{r.org_name} <Pill tone={STATUS_TONE[r.status]}>{r.status}</Pill></p>
                <a href={r.org_url} target="_blank" rel="noopener noreferrer nofollow" className="text-xs text-indigo-600 underline break-all">{r.org_url}</a>
                {r.note && <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">{r.note}</p>}
                <p className="text-[0.625rem] text-slate-400 mt-1">Requested {formatDate(r.created_at)}</p>
              </div>
              <select value={r.status} onChange={(e) => setStatus(r.id, e.target.value)} aria-label={`Status for ${r.org_name}`} className="border border-slate-200 rounded-lg px-2 py-1.5 text-xs">
                {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

export default RequestsTab;
