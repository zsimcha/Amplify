import React, { useEffect, useState } from 'react';
import { AlertTriangle, CalendarClock } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Card, Loading, Pill } from './adminUi';
import { STATUS_TONE, TIER_LABEL, TIER_PRICE, formatDate, money } from './adminUtils';

const Stat = ({ label, value, sub }) => (
  <div className="bg-white border border-slate-100 shadow-soft rounded-2xl p-4">
    <p className="text-[0.5625rem] font-bold uppercase tracking-widest text-slate-400 leading-none mb-2">{label}</p>
    <p className="text-2xl font-black tabular-nums tracking-tight text-indigo-950 leading-none">{value}</p>
    {sub && <p className="text-[0.625rem] text-slate-400 font-medium mt-1.5">{sub}</p>}
  </div>
);

const OverviewTab = ({ onGoTo }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    (async () => {
      const [subs, circles, drawings] = await Promise.all([
        supabase.from('Subscriptions').select('id, tier, status'),
        supabase.rpc('admin_list_circles'),
        supabase.rpc('admin_list_drawings'),
      ]);
      if (subs.error || circles.error || drawings.error) { setError(true); return; }
      setData({ subs: subs.data || [], circles: circles.data || [], drawings: drawings.data || [] });
    })();
  }, []);

  if (error) return <p className="text-sm text-red-600 font-medium">Could not load the overview. Refresh to try again.</p>;
  if (!data) return <Loading />;

  const active = data.subs.filter((s) => s.status === 'active');
  const ending = data.subs.filter((s) => s.status === 'cancelling');
  const pastDue = data.subs.filter((s) => s.status === 'past_due');
  const monthly = active.reduce((sum, s) => sum + (TIER_PRICE[s.tier] || 0), 0);
  const byTier = ['silver', 'gold', 'diamond'].map((t) => ({ tier: t, n: active.filter((s) => s.tier === t).length }));

  const missingBackstop = data.circles.filter((c) => c.status === 'filling' && !c.backstop_end_date);
  const due = data.drawings.filter((d) => d.status === 'scheduled' && d.due);
  const upcoming = data.drawings.filter((d) => d.status === 'scheduled' && d.drawing_date && !d.due).slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Active members" value={active.length} sub={byTier.map((t) => `${TIER_LABEL[t.tier]} ${t.n}`).join(' · ')} />
        <Stat label="Monthly committed" value={money(monthly)} sub="Active members × tier price" />
        <Stat label="Ending" value={ending.length} sub="Cancelled, still in a paid drawing" />
        <Stat label="Past due" value={pastDue.length} />
      </div>

      {(missingBackstop.length > 0 || due.length > 0) && (
        <Card title="Needs attention">
          <ul className="space-y-3">
            {due.map((d) => (
              <li key={`due-${d.id}`} className="flex items-start gap-3">
                <CalendarClock size={16} className="text-indigo-600 shrink-0 mt-0.5" />
                <div className="text-sm text-slate-700">
                  <span className="font-bold">{TIER_LABEL[d.tier]} Circle {d.circle_number}</span>'s {d.kind === 'first' ? 'first' : 'monthly'} drawing was scheduled for {formatDate(d.drawing_date)}.
                  {' '}Once winners are selected, <button onClick={() => onGoTo('circles')} className="text-indigo-600 font-bold underline">mark it as drawn</button>.
                </div>
              </li>
            ))}
            {missingBackstop.map((c) => (
              <li key={`bs-${c.id}`} className="flex items-start gap-3">
                <AlertTriangle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm text-slate-700">
                  <span className="font-bold">{TIER_LABEL[c.tier]} Circle {c.circle_number}</span> has no Backstop End Date.
                  {' '}<button onClick={() => onGoTo('circles')} className="text-indigo-600 font-bold underline">Set one</button> to match its Launch Addendum.
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Upcoming drawings">
        {upcoming.length === 0 ? (
          <p className="text-sm text-slate-500 font-medium">No dated drawings yet. A circle's first drawing gets a date from its backstop, or when it fills.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {upcoming.map((d) => (
              <li key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <span className="font-bold text-slate-800">{TIER_LABEL[d.tier]} Circle {d.circle_number} <span className="font-medium text-slate-400">· {d.kind === 'first' ? 'First drawing' : 'Monthly'}</span></span>
                <span className="flex items-center gap-3">
                  <span className="text-slate-500 tabular-nums">{d.paid_entries} paid entries</span>
                  <span className="font-bold text-slate-800">{formatDate(d.drawing_date)}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Circles">
        {data.circles.length === 0 ? (
          <p className="text-sm text-slate-500 font-medium">No circles yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {data.circles.filter((c) => c.status !== 'retired').map((c) => (
              <span key={c.id} className="inline-flex items-center gap-2 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-bold text-slate-700">
                {TIER_LABEL[c.tier]} {c.circle_number}
                <Pill tone={STATUS_TONE[c.status]}>{c.status}</Pill>
                <span className="tabular-nums text-slate-400">{c.current_members}/400</span>
              </span>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
};

export default OverviewTab;
