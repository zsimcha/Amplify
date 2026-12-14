import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { formatDrawingDate, nextDrawingByCircle } from '../lib/membership';

const TIER_ORDER = { silver: 0, gold: 1, diamond: 2 };
const STATUS_LABELS = { filling: 'Filling', active: 'Active', retired: 'Retired' };

// Live schedule for the Official Rules page. Official Rules §8: when a Circle
// reaches 400, its Drawing Date is posted on the Official Rules page within one
// business day. Reading it straight from the database means it's posted the
// moment the date is set. Circles and drawings hold no personal data and are
// publicly readable.
const DrawingSchedule = () => {
  const [rows, setRows] = useState(null); // null = loading
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [{ data: circles, error: circlesError }, { data: drawings, error: drawingsError }] = await Promise.all([
          supabase.from('circles').select('id, tier, circle_number, status, current_members, filled_at'),
          supabase.from('drawings').select('circle_id, drawing_date, kind, status').eq('status', 'scheduled'),
        ]);
        if (circlesError || drawingsError) throw circlesError || drawingsError;
        const next = nextDrawingByCircle(drawings);
        const list = (circles || [])
          .filter((c) => c.status !== 'retired' && (c.current_members > 0 || next[c.id]?.date))
          .sort((a, b) => (TIER_ORDER[a.tier] - TIER_ORDER[b.tier]) || (a.circle_number - b.circle_number))
          .map((c) => {
            const d = next[c.id];
            let when;
            if (d?.date && c.status === 'filling' && !c.filled_at) when = `No later than ${formatDrawingDate(d.date)}`;
            else if (d?.date) when = formatDrawingDate(d.date);
            else when = 'Posted when the Circle reaches 400';
            return { key: c.id, tier: c.tier, number: c.circle_number, status: STATUS_LABELS[c.status] || c.status, members: Math.min(c.current_members, 400), when };
          });
        if (!cancelled) setRows(list);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (failed) return null;

  return (
    <section id="drawing-schedule" className="mb-12 md:mb-16 rounded-2xl border border-slate-200 bg-slate-50 p-5 md:p-7 scroll-mt-24">
      <h2 className="text-lg md:text-xl font-bold text-slate-900 tracking-tight mb-1">Drawing Schedule</h2>
      <p className="text-xs md:text-sm text-slate-500 font-medium mb-5 leading-relaxed">
        Each Circle's first Drawing Date is posted here within one business day of the Circle reaching 400 paid
        Participants (Section 8). Dates are Eastern Time.
      </p>

      {rows === null ? (
        <p className="text-sm text-slate-400 font-medium animate-pulse">Loading schedule...</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-600 font-medium">No Circles are open yet. Drawing dates will appear here as Circles are scheduled.</p>
      ) : (
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="text-[0.625rem] md:text-xs uppercase tracking-widest text-slate-400">
                <th className="font-bold py-2 px-1">Circle</th>
                <th className="font-bold py-2 px-1">Status</th>
                <th className="font-bold py-2 px-1 text-right">Members</th>
                <th className="font-bold py-2 px-1 text-right">Next Drawing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((r) => (
                <tr key={r.key}>
                  <td className="py-2.5 px-1 font-bold text-slate-800 whitespace-nowrap"><span className="capitalize">{r.tier}</span> {r.number}</td>
                  <td className="py-2.5 px-1 text-slate-600">{r.status}</td>
                  <td className="py-2.5 px-1 text-right tabular-nums text-slate-600">{r.members} / 400</td>
                  <td className="py-2.5 px-1 text-right text-slate-800 font-medium">{r.when}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export default DrawingSchedule;
