import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Card, Feedback, Loading } from './adminUi';
import { buttonClass, formatDate, rpcMessage } from './adminUtils';

const SettingsTab = () => {
  const [form, setForm] = useState(null);
  const [saved, setSaved] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('admin_get_program_settings');
      if (error) { setFeedback({ kind: 'error', text: 'Could not load settings.' }); return; }
      const f = {
        drawing_day: String(data.drawing_day),
        min_days: String(data.min_days_fill_to_first_drawing),
        backstop_months: data.backstop_months === null ? '' : String(data.backstop_months),
      };
      setForm(f);
      setSaved({ ...f, updated_at: data.updated_at });
    })();
  }, []);

  if (!form) return feedback ? <Feedback feedback={feedback} /> : <Loading />;

  const dirty = ['drawing_day', 'min_days', 'backstop_months'].some((k) => form[k] !== saved[k]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    const { data, error } = await supabase.rpc('admin_update_program_settings', {
      p_drawing_day: Number(form.drawing_day),
      p_min_days_fill_to_first_drawing: Number(form.min_days),
      p_backstop_months: form.backstop_months === '' ? null : Number(form.backstop_months),
    });
    setSaving(false);
    if (error) { setFeedback({ kind: 'error', text: rpcMessage(error, 'Could not save settings.') }); return; }
    setSaved({ ...form, updated_at: data?.updated_at });
    setFeedback({ kind: 'success', text: 'Settings saved. They apply to dates scheduled from now on; dates already set don\'t move.' });
  };

  const field = (key, label, help, props = {}) => (
    <div>
      <label htmlFor={`setting-${key}`} className="block text-xs font-bold text-slate-700 mb-1">{label}</label>
      <input
        id={`setting-${key}`}
        type="number"
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className="w-32 border border-slate-200 rounded-lg px-3 py-2 text-sm"
        {...props}
      />
      <p className="text-[0.6875rem] text-slate-500 mt-1 leading-relaxed max-w-xl">{help}</p>
    </div>
  );

  return (
    <Card title="Program settings">
      <form onSubmit={save} className="space-y-5">
        {field('drawing_day', 'Drawing Date (day of month)', 'The Official Rules "Drawing Date". If it falls on a weekend it moves to the following Monday. Holidays are not accounted for. Must match the Rules.', { min: 1, max: 28, required: true })}
        {field('min_days', 'Days from filling to first drawing', 'A circle that fills gets its first drawing on the first Drawing Date at least this many days later (Rules §8 says 14).', { min: 0, max: 90, required: true })}
        {field('backstop_months', 'Automatic backstop (months)', 'If set, each new circle gets a Backstop End Date this many months after it opens, rounded to a Drawing Date. Leave blank to set every backstop by hand on the Circles tab. Must match your Circle Launch Addenda.', { min: 1, max: 36, placeholder: 'Off' })}
        <div className="flex items-center gap-3">
          <button type="submit" disabled={!dirty || saving} className={buttonClass('primary')}>{saving ? 'Saving...' : 'Save settings'}</button>
          {saved?.updated_at && <span className="text-[0.625rem] text-slate-400">Last changed {formatDate(saved.updated_at)}</span>}
        </div>
        <Feedback feedback={feedback} />
      </form>
    </Card>
  );
};

export default SettingsTab;
