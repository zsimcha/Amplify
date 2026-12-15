import React, { useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Card, Loading, Pill } from './adminUi';
import { STATUS_TONE, TIER_LABEL, buttonClass, downloadCsv, formatDate } from './adminUtils';

const STATUS_FILTERS = ['all', 'active', 'cancelling', 'past_due', 'cancelled'];

const MembersTab = () => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');

  useEffect(() => {
    (async () => {
      const { data, error: loadError } = await supabase
        .from('Subscriptions')
        .select('id, "full name", display_name, email, phone, city, state, tier, status, created_at, cancel_requested_at, user_id, communities(name), circles(circle_number)')
        .order('created_at', { ascending: false });
      if (loadError) { setError(true); return; }
      setRows(data || []);
    })();
  }, []);

  const filtered = useMemo(() => {
    if (!rows) return [];
    const q = query.trim().toLowerCase();
    return rows.filter((r) => (status === 'all' || r.status === status)
      && (!q || [r['full name'], r.email, r.phone, r.city, r.communities?.name].some((v) => v && String(v).toLowerCase().includes(q))));
  }, [rows, query, status]);

  if (error) return <p className="text-sm text-red-600 font-medium">Could not load members. Refresh to try again.</p>;
  if (!rows) return <Loading />;

  const exportCsv = () => downloadCsv(`members-${new Date().toISOString().slice(0, 10)}.csv`, [
    { label: 'Name', value: (r) => r['full name'] },
    { label: 'Email', value: (r) => r.email },
    { label: 'Phone', value: (r) => r.phone },
    { label: 'City', value: (r) => r.city },
    { label: 'State', value: (r) => r.state },
    { label: 'Tier', value: (r) => r.tier },
    { label: 'Circle', value: (r) => r.circles?.circle_number },
    { label: 'Status', value: (r) => r.status },
    { label: 'Community', value: (r) => r.communities?.name },
    { label: 'Joined', value: (r) => r.created_at },
    { label: 'Account confirmed', value: (r) => (r.user_id ? 'yes' : 'no') },
  ], filtered);

  return (
    <Card
      title={`Members (${filtered.length}${filtered.length !== rows.length ? ` of ${rows.length}` : ''})`}
      action={<button onClick={exportCsv} disabled={filtered.length === 0} className={`${buttonClass('secondary')} inline-flex items-center gap-1.5`}><Download size={12} /> CSV</button>}
    >
      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <label className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, phone, city, community"
            aria-label="Search members"
            className="w-full border border-slate-200 rounded-lg pl-8 pr-3 py-2 text-sm"
          />
        </label>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status" className="border border-slate-200 rounded-lg px-3 py-2 text-sm">
          {STATUS_FILTERS.map((s) => <option key={s} value={s}>{s === 'all' ? 'All statuses' : s.replace('_', ' ')}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-slate-500 font-medium py-4">{rows.length === 0 ? 'No members yet.' : 'No members match.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[0.5625rem] uppercase tracking-widest text-slate-400">
                <th className="font-bold py-2 px-2">Member</th>
                <th className="font-bold py-2 px-2">Tier</th>
                <th className="font-bold py-2 px-2">Status</th>
                <th className="font-bold py-2 px-2">Community</th>
                <th className="font-bold py-2 px-2">Joined</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="py-2.5 px-2">
                    <p className="font-bold text-slate-800">{r['full name']}</p>
                    <p className="text-xs text-slate-500 break-all">{r.email}{r.phone ? ` · ${r.phone}` : ''}</p>
                    {!r.user_id && <p className="text-[0.625rem] font-bold text-amber-600">Email not confirmed yet</p>}
                  </td>
                  <td className="py-2.5 px-2 whitespace-nowrap">{TIER_LABEL[r.tier]}{r.circles?.circle_number ? <span className="text-slate-400"> · Circle {r.circles.circle_number}</span> : ''}</td>
                  <td className="py-2.5 px-2"><Pill tone={STATUS_TONE[r.status]}>{r.status === 'cancelling' ? 'ending' : r.status.replace('_', ' ')}</Pill></td>
                  <td className="py-2.5 px-2 text-slate-600">{r.communities?.name || '—'}</td>
                  <td className="py-2.5 px-2 text-slate-500 whitespace-nowrap">{formatDate(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
};

export default MembersTab;
