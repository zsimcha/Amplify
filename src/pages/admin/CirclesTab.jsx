import React, { useEffect, useState } from 'react';
import { Download, CheckCircle2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { Card, Feedback, Loading, Pill } from './adminUi';
import { STATUS_TONE, TIER_LABEL, buttonClass, downloadCsv, formatDate, rpcMessage } from './adminUtils';

// One circle row, with its Backstop End Date editable while it's filling.
const CircleRow = ({ circle, onSaved }) => {
  const [backstop, setBackstop] = useState(circle.backstop_end_date || '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const dirty = (circle.backstop_end_date || '') !== backstop;

  const save = async () => {
    setSaving(true);
    setFeedback(null);
    const { error } = await supabase.rpc('admin_set_circle_backstop', { p_circle_id: circle.id, p_backstop: backstop || null });
    setSaving(false);
    if (error) { setFeedback({ kind: 'error', text: rpcMessage(error, 'Could not save the backstop date.') }); return; }
    setFeedback({ kind: 'success', text: 'Backstop saved.' });
    onSaved();
  };

  return (
    <tr className="align-top">
      <td className="py-3 px-2 font-bold text-slate-800 whitespace-nowrap">{TIER_LABEL[circle.tier]} {circle.circle_number}</td>
      <td className="py-3 px-2"><Pill tone={STATUS_TONE[circle.status]}>{circle.status}</Pill></td>
      <td className="py-3 px-2 tabular-nums text-slate-700 whitespace-nowrap">
        {circle.current_members}/400
        <div className="text-[0.625rem] text-slate-400 font-medium">
          {circle.active_members} active{circle.ending_members ? ` · ${circle.ending_members} ending` : ''}{circle.held_seats ? ` · ${circle.held_seats} held` : ''}
        </div>
      </td>
      <td className="py-3 px-2">
        {circle.status === 'filling' ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <input
                type="date"
                aria-label={`Backstop End Date for ${TIER_LABEL[circle.tier]} Circle ${circle.circle_number}`}
                value={backstop}
                onChange={(e) => setBackstop(e.target.value)}
                className="border border-slate-200 rounded-lg px-2 py-1 text-xs"
              />
              <button onClick={save} disabled={!dirty || saving} className={buttonClass('primary')}>{saving ? 'Saving...' : 'Save'}</button>
            </div>
            {!circle.backstop_end_date && !dirty && <p className="text-[0.625rem] font-bold text-amber-600">Required: set from the Launch Addendum</p>}
            <Feedback feedback={feedback} />
          </div>
        ) : (
          <span className="text-slate-500 text-xs">{formatDate(circle.backstop_end_date)}</span>
        )}
      </td>
      <td className="py-3 px-2 text-xs text-slate-700 whitespace-nowrap">
        {circle.next_drawing?.date ? formatDate(circle.next_drawing.date) : circle.status === 'retired' ? '—' : 'Not scheduled'}
        {circle.filled_at && <div className="text-[0.625rem] text-slate-400">Filled {formatDate(circle.filled_at)}</div>}
      </td>
    </tr>
  );
};

const CirclesTab = () => {
  const [circles, setCircles] = useState(null);
  const [drawings, setDrawings] = useState(null);
  const [error, setError] = useState(false);
  const [confirming, setConfirming] = useState(null); // drawing awaiting confirmation
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const [reloadKey, setReloadKey] = useState(0);
  const load = () => setReloadKey((k) => k + 1);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [c, d] = await Promise.all([supabase.rpc('admin_list_circles'), supabase.rpc('admin_list_drawings')]);
      if (cancelled) return;
      if (c.error || d.error) { setError(true); return; }
      setCircles(c.data || []);
      setDrawings(d.data || []);
    })();
    return () => { cancelled = true; };
  }, [reloadKey]);

  const downloadEntries = async (d) => {
    setBusyId(d.id);
    const { data, error: rosterError } = await supabase
      .from('sweepstakes_roster')
      .select('drawing_date, circle_tier, circle_number, "full name", email, phone, membership_status, entered_at')
      .eq('drawing_id', d.id);
    setBusyId(null);
    if (rosterError) { setFeedback({ kind: 'error', text: 'Could not load the entries for that drawing.' }); return; }
    downloadCsv(
      `entries-${d.tier}-circle-${d.circle_number}-${d.drawing_date || 'unscheduled'}.csv`,
      [
        { label: 'Full name', value: (r) => r['full name'] },
        { label: 'Email', value: (r) => r.email },
        { label: 'Phone', value: (r) => r.phone },
        { label: 'Membership status', value: (r) => r.membership_status },
        { label: 'Entered at', value: (r) => r.entered_at },
      ],
      data || [],
    );
  };

  const markDrawn = async (d) => {
    setBusyId(d.id);
    setFeedback(null);
    const { data, error: markError } = await supabase.rpc('admin_mark_drawing_held', { p_drawing_id: d.id });
    setBusyId(null);
    setConfirming(null);
    if (markError) { setFeedback({ kind: 'error', text: rpcMessage(markError, 'Could not mark that drawing as drawn.') }); return; }
    const parts = [`${TIER_LABEL[d.tier]} Circle ${d.circle_number} marked as drawn.`];
    if (data?.circle_status && d.kind === 'first') parts.push(`The circle is now ${data.circle_status}.`);
    if (data?.cancellations_completed) parts.push(`${data.cancellations_completed} cancelled membership(s) ended.`);
    if (data?.members_moved) parts.push(`${data.members_moved} member(s) moved into open seats.`);
    if (data?.retired_members_waiting_for_room) parts.push(`${data.retired_members_waiting_for_room} retired-circle member(s) still waiting for a seat.`);
    setFeedback({ kind: 'success', text: parts.join(' ') });
    load();
  };

  if (error) return <p className="text-sm text-red-600 font-medium">Could not load circles. Refresh to try again.</p>;
  if (!circles || !drawings) return <Loading />;

  const scheduled = drawings.filter((d) => d.status === 'scheduled');
  const held = drawings.filter((d) => d.status === 'held');

  return (
    <div className="space-y-6">
      <Feedback feedback={feedback} />

      <Card title="Circles">
        <p className="text-xs text-slate-500 font-medium mb-3 leading-relaxed">
          Every Filling circle needs a Backstop End Date matching its Circle Launch Addendum; it must fall on a Drawing Date.
          A circle's first drawing is the earlier of its backstop and the first Drawing Date at least 14 days after it fills.
          Monthly drawing dates are set automatically from the Drawing Date in Settings.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="text-[0.5625rem] uppercase tracking-widest text-slate-400">
                <th className="font-bold py-2 px-2">Circle</th>
                <th className="font-bold py-2 px-2">Status</th>
                <th className="font-bold py-2 px-2">Seats</th>
                <th className="font-bold py-2 px-2">Backstop End Date</th>
                <th className="font-bold py-2 px-2">Next drawing</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {circles.map((c) => <CircleRow key={`${c.id}-${c.backstop_end_date}`} circle={c} onSaved={load} />)}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Upcoming drawings">
        {scheduled.length === 0 ? (
          <p className="text-sm text-slate-500 font-medium">Nothing scheduled.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {scheduled.map((d) => (
              <li key={d.id} className="py-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="text-sm">
                  <p className="font-bold text-slate-800">{TIER_LABEL[d.tier]} Circle {d.circle_number} · {d.kind === 'first' ? 'First drawing' : 'Monthly drawing'}</p>
                  <p className="text-xs text-slate-500">{d.drawing_date ? formatDate(d.drawing_date) : 'No date yet'} · {d.paid_entries} paid entries{d.due ? ' · due now' : ''}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => downloadEntries(d)} disabled={busyId === d.id} className={`${buttonClass('secondary')} inline-flex items-center gap-1.5`}>
                    <Download size={12} /> Entries CSV
                  </button>
                  <button
                    onClick={() => setConfirming(d)}
                    disabled={!d.due || busyId === d.id}
                    title={d.due ? '' : 'Available on or after the drawing date'}
                    className={`${buttonClass('primary')} inline-flex items-center gap-1.5`}
                  >
                    <CheckCircle2 size={12} /> Mark as drawn
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="text-[0.625rem] text-slate-400 font-medium mt-3">
          The entries CSV is the paid entries only; add valid mail-in (AMOE) entries for the drawing before selecting winners.
        </p>
      </Card>

      {held.length > 0 && (
        <Card title="Past drawings">
          <ul className="divide-y divide-slate-100">
            {held.map((d) => (
              <li key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <span className="font-bold text-slate-800">{TIER_LABEL[d.tier]} Circle {d.circle_number} <span className="font-medium text-slate-400">· {d.kind === 'first' ? 'First' : 'Monthly'}</span></span>
                <span className="text-slate-500 text-xs">{formatDate(d.drawing_date)} · {d.paid_entries} paid entries · drawn {formatDate(d.held_at)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {confirming && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50" role="dialog" aria-modal="true" aria-label="Confirm drawing">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
            <h3 className="text-lg font-bold text-indigo-950 mb-2">
              Mark {TIER_LABEL[confirming.tier]} Circle {confirming.circle_number}'s {confirming.kind === 'first' ? 'first' : 'monthly'} drawing ({formatDate(confirming.drawing_date)}) as drawn?
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed mb-3">Do this only after the winners have been selected. It can't be undone. It will:</p>
            <ul className="text-sm text-slate-600 list-disc pl-5 space-y-1 mb-5">
              <li>close this drawing's {confirming.paid_entries} paid entries;</li>
              {confirming.kind === 'first' && <li>make the circle Active (or Retired if it never reached 400);</li>}
              <li>end memberships that were cancelled after paying for this drawing;</li>
              <li>fill open seats in active circles from members waiting in retired circles;</li>
              <li>schedule the circle's next drawing.</li>
            </ul>
            <div className="flex gap-2 justify-end">
              <button onClick={() => setConfirming(null)} className={buttonClass('secondary')}>Cancel</button>
              <button onClick={() => markDrawn(confirming)} disabled={busyId === confirming.id} className={buttonClass('primary')}>
                {busyId === confirming.id ? 'Saving...' : 'Yes, mark as drawn'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CirclesTab;
