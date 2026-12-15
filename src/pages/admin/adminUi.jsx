// Shared building blocks for the admin dashboard.
import React from 'react';
import { AlertCircle, CheckCircle } from 'lucide-react';

const PILL_STYLES = {
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  slate: 'bg-slate-100 text-slate-500 border-slate-200',
  red: 'bg-red-50 text-red-600 border-red-200',
};

export const Pill = ({ tone = 'slate', children }) => (
  <span className={`inline-block text-[0.5625rem] font-black uppercase tracking-widest px-2 py-0.5 rounded-full border whitespace-nowrap ${PILL_STYLES[tone] || PILL_STYLES.slate}`}>
    {children}
  </span>
);

export const Card = ({ title, action, children }) => (
  <div className="bg-white rounded-2xl border border-slate-100 shadow-soft p-4 md:p-6">
    {(title || action) && (
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-200">
        {title && <h2 className="text-base md:text-lg font-bold tracking-tight text-indigo-950">{title}</h2>}
        {action}
      </div>
    )}
    {children}
  </div>
);

export const Feedback = ({ feedback }) => {
  if (!feedback) return null;
  const error = feedback.kind === 'error';
  return (
    <div className={`p-3 rounded-xl text-xs font-bold flex items-start gap-2 border ${error ? 'bg-red-50 border-red-200 text-red-600' : 'bg-emerald-50 border-emerald-200 text-emerald-700'}`} role={error ? 'alert' : 'status'}>
      {error ? <AlertCircle size={14} className="mt-0.5 shrink-0" /> : <CheckCircle size={14} className="mt-0.5 shrink-0" />}
      <p>{feedback.text}</p>
    </div>
  );
};

export const Loading = ({ label = 'Loading...' }) => (
  <p className="text-sm text-slate-400 font-medium animate-pulse py-4">{label}</p>
);

