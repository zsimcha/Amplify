// src/pages/admin/AdminPage.jsx
// Admin dashboard. The gate that matters is in the database: every admin_*
// function checks is_admin(), and member data is only readable by admins
// through row-level security. This page just presents it.
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import SecondaryNavbar from '../../components/layout/SecondaryNavbar';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../context/AuthContext';
import OverviewTab from './OverviewTab';
import CirclesTab from './CirclesTab';
import MembersTab from './MembersTab';
import RequestsTab from './RequestsTab';
import ReferralsTab from './ReferralsTab';
import SettingsTab from './SettingsTab';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'circles', label: 'Circles & Drawings' },
  { id: 'members', label: 'Members' },
  { id: 'requests', label: 'Org Requests' },
  { id: 'referrals', label: 'Referrals' },
  { id: 'settings', label: 'Settings' },
];

const Shell = ({ children }) => (
  <div className="min-h-screen bg-slate-50 font-sans text-slate-900 flex flex-col">
    <SecondaryNavbar />
    {children}
  </div>
);

const AdminPage = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [isAdmin, setIsAdmin] = useState(null); // null = checking
  const [tab, setTab] = useState('overview');

  useEffect(() => {
    if (!loading && !user) navigate('/login', { replace: true, state: { from: '/admin' } });
  }, [user, loading, navigate]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data, error } = await supabase.rpc('is_admin');
      setIsAdmin(!error && data === true);
    })();
  }, [user]);

  if (loading || !user || isAdmin === null) {
    return (
      <Shell>
        <div className="flex-grow flex items-center justify-center">
          <p className="text-sm font-bold uppercase tracking-widest text-slate-400 animate-pulse">Loading...</p>
        </div>
      </Shell>
    );
  }

  if (!isAdmin) {
    return (
      <Shell>
        <div className="flex-grow flex items-center justify-center px-4">
          <div className="bg-white rounded-2xl border border-slate-100 shadow-soft p-8 text-center max-w-sm">
            <ShieldCheck size={28} className="text-slate-300 mx-auto mb-4" />
            <p className="text-sm text-slate-500 font-medium">You don't have access to this page.</p>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="max-w-6xl mx-auto px-4 py-8 md:py-12 flex-grow w-full">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-slate-400 mb-2">Admin</p>
        <h1 className="text-3xl md:text-4xl font-semibold text-indigo-950 tracking-tight mb-6">Dashboard</h1>

        <div role="tablist" aria-label="Admin sections" className="flex gap-1 overflow-x-auto border-b border-slate-200 mb-6 -mx-4 px-4">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-2.5 text-xs font-black uppercase tracking-widest whitespace-nowrap border-b-2 -mb-px transition-colors ${
                tab === t.id ? 'border-indigo-900 text-indigo-950' : 'border-transparent text-slate-400 hover:text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'overview' && <OverviewTab onGoTo={setTab} />}
        {tab === 'circles' && <CirclesTab />}
        {tab === 'members' && <MembersTab />}
        {tab === 'requests' && <RequestsTab />}
        {tab === 'referrals' && <ReferralsTab />}
        {tab === 'settings' && <SettingsTab />}
      </div>
    </Shell>
  );
};

export default AdminPage;
