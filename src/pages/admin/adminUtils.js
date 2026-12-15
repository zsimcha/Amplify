// Shared constants and helpers for the admin dashboard.

export const TIER_LABEL = { silver: 'Silver', gold: 'Gold', diamond: 'Diamond' };
export const TIER_PRICE = { silver: 250, gold: 500, diamond: 1000 };

export const formatDate = (value) => {
  if (!value) return '—';
  // Plain calendar dates ('2027-01-05') are not instants; don't let the
  // browser's time zone shift them a day.
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

export const money = (dollars) => `$${Math.round(dollars || 0).toLocaleString('en-US')}`;

export const STATUS_TONE = {
  active: 'green', past_due: 'amber', cancelling: 'indigo', cancelled: 'slate',
  filling: 'amber', retired: 'slate', scheduled: 'indigo', held: 'slate',
  pending: 'amber', reviewing: 'indigo', approved: 'green', declined: 'slate',
};

export const buttonClass = (variant = 'primary') => ({
  primary: 'px-3 py-1.5 bg-indigo-900 text-white rounded-lg text-[0.625rem] font-black uppercase tracking-widest hover:bg-black transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
  secondary: 'px-3 py-1.5 bg-white border border-slate-200 text-slate-600 rounded-lg text-[0.625rem] font-black uppercase tracking-widest hover:bg-slate-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
}[variant]);

// Error text from a Supabase RPC: plain RAISE messages are written for people;
// anything else gets a generic fallback.
export const rpcMessage = (error, fallback = 'Something went wrong. Please try again.') =>
  (error?.code === 'P0001' || error?.code === '42501') && error.message ? error.message : fallback;

// Download rows as a CSV file. Values are quoted and formula-leading
// characters neutralised so the file is safe to open in Excel/Sheets.
export function downloadCsv(filename, columns, rows) {
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const lines = [columns.map((c) => cell(c.label)).join(',')]
    .concat(rows.map((r) => columns.map((c) => cell(c.value(r))).join(',')));
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
