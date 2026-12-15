// src/pages/AccountPage.jsx
// Self-service account management. All data access is RLS-scoped to the
// signed-in user; cancellation goes through a definer RPC that verifies
// ownership from auth.uid() server-side. Payment methods and receipts are
// scaffolded for Stripe (Customer Portal) and clearly disabled until
// billing goes live — card data must only ever touch Stripe-hosted UI.
import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  User, Mail, Lock, CreditCard, Receipt, LogOut, AlertCircle,
  CheckCircle, ShieldCheck, ChevronRight, ArrowUpDown, X, Heart, Info, PlusCircle, MapPin, Pencil
} from 'lucide-react';
import StateSelect from '../components/StateSelect';
import { isInvalidPhone, isValidZip } from '../lib/checkoutValidation';
import SecondaryNavbar from '../components/layout/SecondaryNavbar';
import Footer from '../components/layout/Footer';
import CharitySelector from '../components/CharitySelector';
import RequestCauseModal from '../components/RequestCauseModal';
import { supabase } from '../lib/supabase';
import { getMyCauses, saveMyCauses } from '../lib/charities';
import { HIDE_PARTNER_IDENTITIES } from '../config/siteConfig';
import { partners, partnerLogo } from '../data/partners';
import { useAuth } from '../context/AuthContext';
import { fieldClass } from '../lib/formStyles';
import { describeCancellation, formatDrawingDate, upcomingEntriesBySubscription, nextDrawingByCircle, describeCircle } from '../lib/membership';

// Display-only; authoritative pricing lives server-side in process_checkout.
const TIER_DISPLAY = {
  silver:  { price: 250,  prize: '$25,000',  odds: '1 / 100', text: 'text-slate-500',  dot: 'bg-slate-400' },
  gold:    { price: 500,  prize: '$50,000',  odds: '1 / 50',  text: 'text-[#ca8a04]',  dot: 'bg-[#eab308]' },
  diamond: { price: 1000, prize: '$100,000', odds: '1 / 25',  text: 'text-indigo-600', dot: 'bg-[#818cf8]' },
};

const STATUS_STYLES = {
  active:     'bg-emerald-50 text-emerald-700 border-emerald-200',
  past_due:   'bg-amber-50 text-amber-700 border-amber-200',
  cancelling: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  cancelled:  'bg-slate-100 text-slate-500 border-slate-200',
};

const STATUS_LABELS = { active: 'Active', past_due: 'Past Due', cancelling: 'Ending', cancelled: 'Cancelled' };

const SectionCard = ({ icon, title, children }) => (
  <div className="bg-white rounded-2xl md:rounded-[2rem] border border-slate-100 shadow-soft p-6 md:p-8">
    <h2 className="text-lg md:text-xl font-bold tracking-tight text-indigo-950 mb-6 border-b border-slate-200 pb-4 flex items-center gap-2">
      {icon} {title}
    </h2>
    {children}
  </div>
);

const Feedback = ({ kind, children }) => (
  <div className={`mt-4 p-3 rounded-xl text-xs font-bold flex items-start gap-2 animate-in fade-in border ${
    kind === 'error' ? 'bg-red-50 border-red-200 text-red-600' : 'bg-emerald-50 border-emerald-200 text-emerald-700'
  }`}>
    {kind === 'error' ? <AlertCircle size={14} className="mt-0.5 shrink-0" /> : <CheckCircle size={14} className="mt-0.5 shrink-0" />}
    <p>{children}</p>
  </div>
);

const inputClass = fieldClass(false);

const KNOWN_CAUSES = new Set(partners.map((p) => p.slug));

// Small logo for the collapsed causes list; falls back to the org's initial
// when the logo file isn't uploaded yet.
const CauseLogo = ({ partner }) => {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className="w-10 h-10 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0 text-sm font-black">
        {partner.name.charAt(0)}
      </div>
    );
  }
  return (
    <img
      src={partnerLogo(partner)}
      alt=""
      onError={() => setFailed(true)}
      className="w-10 h-10 object-contain shrink-0"
    />
  );
};

const AccountPage = () => {
  const navigate = useNavigate();
  const { user, loading } = useAuth();

  const [subscriptions, setSubscriptions] = useState(null); // null = loading
  const [subsError, setSubsError] = useState(null);
  const [confirmCancelId, setConfirmCancelId] = useState(null);
  const [cancelModalId, setCancelModalId] = useState(null); // retention modal (tiers with a lower option)
  const [cancellingId, setCancellingId] = useState(null);
  const [cancelFeedback, setCancelFeedback] = useState(null);
  const [upcomingEntries, setUpcomingEntries] = useState({});
  const [circleDrawings, setCircleDrawings] = useState({});
  const [resumingId, setResumingId] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const [changePlanId, setChangePlanId] = useState(null); // sub whose plan-picker is open
  const [pendingTier, setPendingTier] = useState(null);   // tier selected, awaiting confirm
  const [changingId, setChangingId] = useState(null);
  const [changeFeedback, setChangeFeedback] = useState(null);

  // Contact details (phone, address, display name). Stored per membership,
  // edited as one set; see update_my_contact_details.
  const [editingDetails, setEditingDetails] = useState(false);
  const [detailsForm, setDetailsForm] = useState(null);
  const [detailsErrors, setDetailsErrors] = useState({});
  const [detailsSaving, setDetailsSaving] = useState(false);
  const [detailsFeedback, setDetailsFeedback] = useState(null);

  const [newEmail, setNewEmail] = useState('');
  const [emailFeedback, setEmailFeedback] = useState(null);
  const [emailSubmitting, setEmailSubmitting] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordFeedback, setPasswordFeedback] = useState(null);
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);

  // Charity selection
  const [savedCauses, setSavedCauses] = useState(null); // null = loading
  const [causesDraft, setCausesDraft] = useState([]);
  const [causesLoadError, setCausesLoadError] = useState(false);
  const [causesSaving, setCausesSaving] = useState(false);
  const [causesFeedback, setCausesFeedback] = useState(null);
  const [editingCauses, setEditingCauses] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);

  useEffect(() => {
    if (cancelModalId === null) return;
    const onKey = (e) => { if (e.key === 'Escape') setCancelModalId(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancelModalId]);

  // Route guard: this page requires a session.
  useEffect(() => {
    if (!loading && !user) {
      navigate('/login', { replace: true });
    }
  }, [user, loading, navigate]);

  const fetchSubscriptions = useCallback(async () => {
    // RLS restricts this to rows where user_id = auth.uid().
    const { data, error } = await supabase
      .from('Subscriptions')
      .select('id, tier, status, circle_id, display_name, is_anonymous, phone, address, city, state, zip_code, created_at, communities(name), circles(circle_number, status, filled_at)')
      .order('created_at', { ascending: true });
    if (error) {
      setSubsError('Could not load your membership. Please refresh the page.');
      setSubscriptions([]);
      return;
    }
    setSubscriptions(data || []);

    // Best effort: which paid drawings each membership is still entered in.
    // The membership list never depends on this.
    try {
      const { data: entries, error: entriesError } = await supabase
        .from('drawing_entries')
        .select('subscription_id, drawings(drawing_date, status)');
      if (!entriesError) setUpcomingEntries(upcomingEntriesBySubscription(entries));
    } catch {
      /* non-fatal */
    }

    // Best effort: each circle's next drawing date (the schedule is public).
    const circleIds = [...new Set((data || []).map((s) => s.circle_id).filter(Boolean))];
    if (circleIds.length) {
      try {
        const { data: drawings, error: drawingsError } = await supabase
          .from('drawings')
          .select('circle_id, drawing_date, kind, status')
          .in('circle_id', circleIds);
        if (!drawingsError) setCircleDrawings(nextDrawingByCircle(drawings));
      } catch {
        /* non-fatal */
      }
    }
  }, []);

  // Admins get a link to the dashboard. Purely a convenience: /admin and the
  // data behind it are protected server-side.
  useEffect(() => {
    if (!user) return;
    (async () => {
      const { data } = await supabase.rpc('is_admin');
      setIsAdmin(data === true);
    })();
  }, [user]);

  useEffect(() => {
    if (user) fetchSubscriptions();
  }, [user, fetchSubscriptions]);

  const loadCauses = useCallback(async () => {
    try {
      // Drop slugs for organizations no longer on the roster. Kept, they'd
      // count toward the 4-cause cap without a tile to deselect them by.
      const slugs = (await getMyCauses()).filter((slug) => KNOWN_CAUSES.has(slug));
      setSavedCauses(slugs);
      setCausesDraft(slugs);
    } catch {
      setCausesLoadError(true);
      setSavedCauses([]);
    }
  }, []);

  useEffect(() => {
    if (user) loadCauses();
  }, [user, loadCauses]);

  const causesDirty = savedCauses !== null && JSON.stringify(causesDraft) !== JSON.stringify(savedCauses);

  const handleSaveCauses = async () => {
    setCausesSaving(true);
    setCausesFeedback(null);
    try {
      await saveMyCauses(causesDraft);
      setSavedCauses(causesDraft);
      setEditingCauses(false);
      setCausesFeedback({ kind: 'success', text: 'Your causes have been updated.' });
    } catch {
      setCausesFeedback({ kind: 'error', text: 'Could not update your causes. Please try again.' });
    } finally {
      setCausesSaving(false);
    }
  };

  const handleCancel = async (subscriptionId) => {
    setCancellingId(subscriptionId);
    setCancelFeedback(null);
    try {
      const { data, error } = await supabase.rpc('cancel_my_subscription', { p_subscription_id: subscriptionId });
      if (error) {
        setCancelFeedback({ kind: 'error', text: 'Could not cancel your membership. Please try again or contact us.' });
        return;
      }
      setCancelFeedback({ kind: 'success', text: describeCancellation(data) });
      await fetchSubscriptions();
    } catch {
      setCancelFeedback({ kind: 'error', text: 'Something went wrong. Please try again.' });
    } finally {
      setCancellingId(null);
      setConfirmCancelId(null);
      setCancelModalId(null);
    }
  };

  // Undo a cancellation that hasn't taken effect yet (status 'cancelling').
  const handleResume = async (subscriptionId) => {
    setResumingId(subscriptionId);
    setCancelFeedback(null);
    try {
      const { data, error } = await supabase.rpc('resume_my_subscription', { p_subscription_id: subscriptionId });
      if (error || data?.success === false) {
        setCancelFeedback({ kind: 'error', text: data?.message || 'Could not keep your membership. Please try again or contact us.' });
        return;
      }
      setCancelFeedback({ kind: 'success', text: "You're staying. Your membership continues as before: same circle, same monthly contribution." });
      await fetchSubscriptions();
    } catch {
      setCancelFeedback({ kind: 'error', text: 'Something went wrong. Please try again.' });
    } finally {
      setResumingId(null);
    }
  };

  const handleChangeTier = async (subscriptionId, newTier) => {
    setChangingId(subscriptionId);
    setChangeFeedback(null);
    try {
      const { data, error } = await supabase.rpc('change_my_tier', {
        p_subscription_id: subscriptionId,
        p_new_tier: newTier,
      });
      if (error) {
        setChangeFeedback({ kind: 'error', text: 'Could not change your plan. Please try again or contact us.' });
        return;
      }
      // The RPC returns { success: false, message } for rejected changes.
      if (data && data.success === false) {
        setChangeFeedback({ kind: 'error', text: data.message || 'Could not change your plan.' });
        return;
      }
      setChangeFeedback({ kind: 'success', text: `Your plan has been changed to ${newTier}. Your monthly contribution updates accordingly.` });
      await fetchSubscriptions();
      setChangePlanId(null);
      setPendingTier(null);
    } catch {
      setChangeFeedback({ kind: 'error', text: 'Something went wrong. Please try again.' });
    } finally {
      setChangingId(null);
    }
  };

  // Contact details are the same across a member's memberships (the server
  // updates them together), so any current one is representative. Cancelled
  // memberships keep whatever was on file and aren't editable.
  const currentSub = subscriptions?.find((s) => ['active', 'past_due', 'cancelling'].includes(s.status)) || null;

  const startEditingDetails = () => {
    setDetailsForm({
      displayName: currentSub.is_anonymous ? '' : (currentSub.display_name || ''),
      isAnonymous: !!currentSub.is_anonymous,
      phone: currentSub.phone || '',
      address: currentSub.address || '',
      city: currentSub.city || '',
      state: currentSub.state || '',
      zipCode: currentSub.zip_code || '',
    });
    setDetailsErrors({});
    setDetailsFeedback(null);
    setEditingDetails(true);
  };

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    setDetailsFeedback(null);

    const errors = {};
    if (isInvalidPhone(detailsForm.phone)) errors.phone = 'Enter a valid 10-digit phone number.';
    if (!detailsForm.address.trim()) errors.address = 'Address is required.';
    if (!detailsForm.city.trim()) errors.city = 'City is required.';
    if (!detailsForm.state) errors.state = 'Select a state.';
    if (!isValidZip(detailsForm.zipCode)) errors.zipCode = 'Enter a valid zip code.';
    setDetailsErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setDetailsSaving(true);
    try {
      const { error } = await supabase.rpc('update_my_contact_details', {
        p_display_name: detailsForm.displayName,
        p_is_anonymous: detailsForm.isAnonymous,
        p_phone: detailsForm.phone,
        p_address: detailsForm.address,
        p_city: detailsForm.city,
        p_state: detailsForm.state,
        p_zip_code: detailsForm.zipCode,
      });
      if (error) {
        // Plain RAISE messages (SQLSTATE P0001) are written for members, e.g.
        // the state minimum-age rule; anything else stays generic.
        setDetailsFeedback({
          kind: 'error',
          text: error.code === 'P0001' && error.message
            ? error.message
            : 'Could not update your details. Please try again or contact us.',
        });
        return;
      }
      await fetchSubscriptions();
      setEditingDetails(false);
      setDetailsFeedback({ kind: 'success', text: 'Your contact details have been updated.' });
    } catch {
      setDetailsFeedback({ kind: 'error', text: 'Something went wrong. Please try again.' });
    } finally {
      setDetailsSaving(false);
    }
  };

  const handleEmailChange = async (e) => {
    e.preventDefault();
    setEmailFeedback(null);
    const emailRegex = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(newEmail)) {
      setEmailFeedback({ kind: 'error', text: 'Enter a valid email address.' });
      return;
    }
    setEmailSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser(
        { email: newEmail.trim() },
        { emailRedirectTo: `${window.location.origin}/account` },
      );
      if (error) {
        setEmailFeedback({ kind: 'error', text: error.message || 'Could not update email.' });
        return;
      }
      setEmailFeedback({ kind: 'success', text: 'Check your inbox — confirmation links were sent to your current and new addresses. The change completes once confirmed.' });
      setNewEmail('');
    } catch {
      setEmailFeedback({ kind: 'error', text: 'Something went wrong. Please try again.' });
    } finally {
      setEmailSubmitting(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setPasswordFeedback(null);
    if (newPassword.length < 8) {
      setPasswordFeedback({ kind: 'error', text: 'Password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordFeedback({ kind: 'error', text: 'Passwords do not match.' });
      return;
    }
    setPasswordSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) {
        setPasswordFeedback({ kind: 'error', text: error.message || 'Could not update password.' });
        return;
      }
      // End every other session, so a device that shouldn't have access (the
      // usual reason to change a password) loses it now.
      await supabase.auth.signOut({ scope: 'others' }).catch(() => {});
      setPasswordFeedback({ kind: 'success', text: 'Your password has been updated and other devices have been signed out.' });
      setNewPassword('');
      setConfirmPassword('');
    } catch {
      setPasswordFeedback({ kind: 'error', text: 'Something went wrong. Please try again.' });
    } finally {
      setPasswordSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    navigate('/');
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-slate-50 font-sans flex flex-col">
        <SecondaryNavbar />
        <div className="flex-grow flex items-center justify-center">
          <p className="text-sm font-bold uppercase tracking-widest text-slate-400 animate-pulse">Loading...</p>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 flex flex-col">
      <SecondaryNavbar />
      {/* data-clarity-mask keeps the member's email, membership, and causes out
          of session replays, as the Privacy Policy promises. */}
      <div className="max-w-3xl mx-auto px-4 py-10 md:py-16 flex-grow w-full space-y-6 md:space-y-8" data-clarity-mask="true">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.3em] text-slate-400 mb-2">My Account</p>
            <h1 className="text-3xl md:text-4xl font-semibold text-indigo-950 tracking-tight">Welcome back.</h1>
          </div>
          <div className="flex items-center gap-5">
            {isAdmin && (
              <Link to="/admin" className="inline-flex items-center gap-2 text-indigo-600 font-bold hover:text-indigo-900 transition-colors uppercase tracking-widest text-[0.625rem] md:text-xs">
                <ShieldCheck size={14} /> Admin
              </Link>
            )}
            <button
              onClick={handleSignOut}
              className="inline-flex items-center gap-2 text-slate-500 font-bold hover:text-indigo-900 transition-colors uppercase tracking-widest text-[0.625rem] md:text-xs"
            >
              <LogOut size={14} /> Sign Out
            </button>
          </div>
        </div>

        {/* ============ MEMBERSHIP ============ */}
        <SectionCard icon={<ShieldCheck size={18} className="text-slate-400" />} title="Membership">
          {subscriptions === null ? (
            <p className="text-sm text-slate-400 font-medium animate-pulse">Loading your membership...</p>
          ) : subsError ? (
            <Feedback kind="error">{subsError}</Feedback>
          ) : subscriptions.length === 0 ? (
            <div className="text-center py-6">
              <p className="text-sm text-slate-500 font-medium mb-4">No membership is linked to this account yet.</p>
              <button
                onClick={() => navigate('/circles')}
                className="inline-flex items-center gap-2 text-indigo-600 font-bold hover:text-indigo-900 transition-colors uppercase tracking-widest text-xs"
              >
                Join a circle <ChevronRight size={14} />
              </button>
              <p className="text-[0.625rem] text-slate-400 font-medium mt-4">
                Recently joined? If you haven't confirmed your email yet, your membership links up as soon as you do.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {subscriptions.map((sub) => {
                const tierStyle = TIER_DISPLAY[sub.tier] || TIER_DISPLAY.silver;
                const statusStyle = STATUS_STYLES[sub.status] || STATUS_STYLES.cancelled;
                const isActive = sub.status === 'active';
                return (
                  <div key={sub.id} id={`membership-${sub.id}`} className="border border-slate-200 rounded-xl md:rounded-2xl p-4 md:p-5">
                    <div className="flex items-center justify-between flex-wrap gap-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-2.5 h-2.5 rounded-full ${tierStyle.dot}`}></div>
                        <div>
                          <p className={`text-lg md:text-xl font-black uppercase italic tracking-tight leading-none ${tierStyle.text}`}>{sub.tier}</p>
                          <p className="text-[0.625rem] font-bold uppercase tracking-widest text-slate-400 mt-1">
                            {sub.communities?.name || 'General'} · ${tierStyle.price}/month
                          </p>
                        </div>
                      </div>
                      <span className={`text-[0.625rem] font-black uppercase tracking-widest px-3 py-1 rounded-full border ${statusStyle}`}>
                        {STATUS_LABELS[sub.status] || sub.status}
                      </span>
                    </div>

                    {(() => {
                      const info = sub.status !== 'cancelled' ? describeCircle(sub.circles, circleDrawings[sub.circle_id]) : null;
                      if (!info) return null;
                      return (
                        <div className="mt-4 rounded-xl bg-slate-50 border border-slate-100 px-3.5 py-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black text-slate-700">{info.name}</span>
                            <span className="text-[0.5625rem] font-black uppercase tracking-widest px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-500">{info.status}</span>
                          </div>
                          <p className="text-[0.6875rem] md:text-xs text-slate-500 font-medium mt-1 leading-relaxed">{info.detail}</p>
                        </div>
                      );
                    })()}

                    {sub.status === 'cancelling' && (
                      <div className="mt-4 pt-4 border-t border-slate-100">
                        <p className="text-xs md:text-[0.8125rem] text-slate-600 font-medium leading-relaxed mb-3">
                          You've cancelled and won't be charged again. You're still in{' '}
                          {upcomingEntries[sub.id]?.date
                            ? `the ${formatDrawingDate(upcomingEntries[sub.id].date)} drawing`
                            : upcomingEntries[sub.id]
                              ? "your circle's first drawing"
                              : 'the next drawing'}
                          , which you've already paid for, and your membership ends after it.
                        </p>
                        <button
                          onClick={() => handleResume(sub.id)}
                          disabled={resumingId === sub.id}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-indigo-200 text-indigo-700 text-[0.625rem] font-black uppercase tracking-widest hover:bg-indigo-50 hover:border-indigo-300 transition-colors disabled:opacity-60"
                        >
                          {resumingId === sub.id ? 'Saving...' : 'Keep my membership'}
                        </button>
                      </div>
                    )}

                    {isActive && (
                      <div className="mt-4 pt-4 border-t border-slate-100 space-y-4">
                        {/* CHANGE PLAN — the primary, visible membership action */}
                        {changePlanId === sub.id ? (
                          <div className="animate-in fade-in">
                            <p className="text-xs font-bold text-slate-700 mb-3">Choose your plan</p>
                            <div className="grid grid-cols-3 gap-2">
                              {['silver', 'gold', 'diamond'].map((t) => {
                                const ts = TIER_DISPLAY[t];
                                const isCurrent = t === sub.tier;
                                const isPending = t === pendingTier;
                                return (
                                  <button
                                    key={t}
                                    type="button"
                                    disabled={isCurrent || changingId === sub.id}
                                    onClick={() => setPendingTier(isPending ? null : t)}
                                    className={`relative p-3 rounded-xl border-2 text-center transition-all ${
                                      isCurrent
                                        ? 'border-slate-200 bg-slate-50 cursor-default'
                                        : isPending
                                          ? 'border-indigo-600 bg-indigo-50 ring-2 ring-indigo-100'
                                          : 'border-slate-200 bg-white hover:border-slate-300'
                                    }`}
                                  >
                                    {isCurrent && <p className="text-[0.5rem] font-black uppercase tracking-widest text-slate-400 mb-1">Current</p>}
                                    <p className={`text-sm font-black uppercase italic tracking-tight ${ts.text}`}>{t}</p>
                                    <p className="text-[0.625rem] font-bold text-slate-500 mt-0.5">${ts.price}/mo</p>
                                    <div className="mt-2 pt-2 border-t border-slate-100 space-y-1.5 text-left">
                                      <div>
                                        <p className="text-[0.5rem] font-bold uppercase tracking-widest text-slate-400 leading-none">Grand Prize</p>
                                        <p className={`text-[0.6875rem] font-black ${ts.text}`}>{ts.prize}</p>
                                      </div>
                                      <div>
                                        <p className="text-[0.5rem] font-bold uppercase tracking-widest text-slate-400 leading-none">Odds up to</p>
                                        <p className="text-[0.6875rem] font-black text-slate-700 tabular-nums">{ts.odds}</p>
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>

                            {pendingTier ? (
                              <div className="mt-3 bg-indigo-50 border border-indigo-100 rounded-xl p-3 animate-in fade-in">
                                <p className="text-[0.6875rem] text-indigo-900 font-medium leading-relaxed mb-3">
                                  {TIER_DISPLAY[pendingTier].price > tierStyle.price ? 'Upgrade' : 'Downgrade'} to{' '}
                                  <span className="font-black uppercase">{pendingTier}</span> — your monthly contribution changes from{' '}
                                  <span className="font-bold">${tierStyle.price}</span> to <span className="font-bold">${TIER_DISPLAY[pendingTier].price}</span>, and you'll move to a {pendingTier} circle.
                                </p>
                                <div className="flex gap-2">
                                  <button
                                    onClick={() => handleChangeTier(sub.id, pendingTier)}
                                    disabled={changingId === sub.id}
                                    className="px-4 py-2 bg-indigo-900 text-white rounded-lg text-[0.625rem] font-black uppercase tracking-widest hover:bg-black transition-colors disabled:opacity-60"
                                  >
                                    {changingId === sub.id ? 'Changing...' : 'Confirm Change'}
                                  </button>
                                  <button
                                    onClick={() => { setChangePlanId(null); setPendingTier(null); }}
                                    disabled={changingId === sub.id}
                                    className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded-lg text-[0.625rem] font-black uppercase tracking-widest hover:bg-slate-50 transition-colors"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                onClick={() => { setChangePlanId(null); setPendingTier(null); }}
                                className="mt-3 text-[0.625rem] font-bold uppercase tracking-widest text-slate-400 hover:text-slate-600 transition-colors"
                              >
                                Close
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            onClick={() => { setChangePlanId(sub.id); setPendingTier(null); setChangeFeedback(null); }}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-indigo-200 text-indigo-700 text-[0.625rem] font-black uppercase tracking-widest hover:bg-indigo-50 hover:border-indigo-300 transition-colors"
                          >
                            <ArrowUpDown size={12} /> Change plan
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              {changeFeedback && <Feedback kind={changeFeedback.kind}>{changeFeedback.text}</Feedback>}
            </div>
          )}
        </SectionCard>

        {/* ============ CONTACT DETAILS ============ */}
        {currentSub && (
          <SectionCard icon={<MapPin size={18} className="text-slate-400" />} title="Contact Details">
            {editingDetails && detailsForm ? (
              <form onSubmit={handleSaveDetails} className="space-y-4" noValidate>
                <div>
                  <div className="flex justify-between items-end mb-2">
                    <label htmlFor="details-display-name" className="block text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-500">Display Name</label>
                    <label className="flex items-center gap-2 cursor-pointer group">
                      <input
                        type="checkbox"
                        checked={detailsForm.isAnonymous}
                        onChange={(e) => setDetailsForm({ ...detailsForm, isAnonymous: e.target.checked })}
                        className="accent-indigo-900 w-3.5 h-3.5 cursor-pointer rounded-sm"
                      />
                      <span className="text-[0.625rem] font-bold text-slate-500 uppercase tracking-widest group-hover:text-slate-700 transition-colors select-none">Make Anonymous</span>
                    </label>
                  </div>
                  <input
                    id="details-display-name"
                    type="text"
                    maxLength={80}
                    disabled={detailsForm.isAnonymous}
                    value={detailsForm.isAnonymous ? 'Anonymous' : detailsForm.displayName}
                    onChange={(e) => setDetailsForm({ ...detailsForm, displayName: e.target.value })}
                    className={fieldClass(false, detailsForm.isAnonymous ? 'bg-slate-100 text-slate-400 italic' : '')}
                    placeholder="How you'll appear to others"
                  />
                </div>

                <div>
                  <label htmlFor="details-phone" className="block text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">Phone</label>
                  <input
                    id="details-phone"
                    type="tel"
                    autoComplete="tel"
                    maxLength={30}
                    value={detailsForm.phone}
                    onChange={(e) => { if (/^[\d\s()+-]*$/.test(e.target.value)) setDetailsForm({ ...detailsForm, phone: e.target.value }); }}
                    className={fieldClass(!!detailsErrors.phone)}
                  />
                  {detailsErrors.phone && <p className="text-red-500 text-[0.625rem] mt-1 font-bold">{detailsErrors.phone}</p>}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="details-address" className="block text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">Address</label>
                    <input
                      id="details-address"
                      type="text"
                      autoComplete="street-address"
                      maxLength={200}
                      value={detailsForm.address}
                      onChange={(e) => setDetailsForm({ ...detailsForm, address: e.target.value })}
                      className={fieldClass(!!detailsErrors.address)}
                    />
                    {detailsErrors.address && <p className="text-red-500 text-[0.625rem] mt-1 font-bold">{detailsErrors.address}</p>}
                  </div>
                  <div>
                    <label htmlFor="details-city" className="block text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">City</label>
                    <input
                      id="details-city"
                      type="text"
                      autoComplete="address-level2"
                      maxLength={100}
                      value={detailsForm.city}
                      onChange={(e) => setDetailsForm({ ...detailsForm, city: e.target.value })}
                      className={fieldClass(!!detailsErrors.city)}
                    />
                    {detailsErrors.city && <p className="text-red-500 text-[0.625rem] mt-1 font-bold">{detailsErrors.city}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="details-state" className="block text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">State</label>
                    <StateSelect
                      id="details-state"
                      value={detailsForm.state}
                      onChange={(state) => setDetailsForm({ ...detailsForm, state })}
                      hasError={!!detailsErrors.state}
                    />
                    {detailsErrors.state && <p className="text-red-500 text-[0.625rem] mt-1 font-bold">{detailsErrors.state}</p>}
                  </div>
                  <div>
                    <label htmlFor="details-zip" className="block text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">Zip Code</label>
                    <input
                      id="details-zip"
                      type="text"
                      autoComplete="postal-code"
                      maxLength={10}
                      value={detailsForm.zipCode}
                      onChange={(e) => setDetailsForm({ ...detailsForm, zipCode: e.target.value.replace(/[^\d-]/g, '') })}
                      className={fieldClass(!!detailsErrors.zipCode)}
                    />
                    {detailsErrors.zipCode && <p className="text-red-500 text-[0.625rem] mt-1 font-bold">{detailsErrors.zipCode}</p>}
                  </div>
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={detailsSaving}
                    className="px-6 py-3 bg-indigo-900 text-white rounded-xl font-black uppercase tracking-widest text-[0.625rem] md:text-xs hover:bg-black transition-all disabled:opacity-70"
                  >
                    {detailsSaving ? 'Saving...' : 'Save Details'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEditingDetails(false); setDetailsFeedback(null); }}
                    disabled={detailsSaving}
                    className="text-[0.625rem] font-bold uppercase tracking-widest text-slate-400 hover:text-slate-600 transition-colors"
                  >
                    Cancel
                  </button>
                </div>
                <p className="text-[0.625rem] text-slate-400 font-medium leading-relaxed">
                  Need to correct the legal name on your membership? Email <a href="mailto:support@amplifygive.com" className="underline hover:text-slate-600 transition-colors">support@amplifygive.com</a>.
                </p>
              </form>
            ) : (
              <>
                <dl className="space-y-3 text-sm">
                  <div className="flex gap-4">
                    <dt className="w-28 shrink-0 text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-400 pt-0.5">Display Name</dt>
                    <dd className="font-medium text-slate-800 min-w-0 break-words">{currentSub.is_anonymous ? 'Anonymous' : (currentSub.display_name || '—')}</dd>
                  </div>
                  <div className="flex gap-4">
                    <dt className="w-28 shrink-0 text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-400 pt-0.5">Phone</dt>
                    <dd className="font-medium text-slate-800 min-w-0 break-words">{currentSub.phone || '—'}</dd>
                  </div>
                  <div className="flex gap-4">
                    <dt className="w-28 shrink-0 text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-400 pt-0.5">Address</dt>
                    <dd className="font-medium text-slate-800 min-w-0 break-words">
                      {currentSub.address || '—'}
                      {(currentSub.city || currentSub.state || currentSub.zip_code) && (
                        <><br />{[currentSub.city, [currentSub.state, currentSub.zip_code].filter(Boolean).join(' ')].filter(Boolean).join(', ')}</>
                      )}
                    </dd>
                  </div>
                </dl>
                <button
                  onClick={startEditingDetails}
                  className="mt-5 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-indigo-200 text-indigo-700 text-[0.625rem] font-black uppercase tracking-widest hover:bg-indigo-50 hover:border-indigo-300 transition-colors"
                >
                  <Pencil size={12} /> Edit details
                </button>
              </>
            )}
            {detailsFeedback && <Feedback kind={detailsFeedback.kind}>{detailsFeedback.text}</Feedback>}
          </SectionCard>
        )}

        {/* ============ YOUR CAUSES ============ */}
        <SectionCard icon={<Heart size={18} className="text-slate-400" />} title="Your Causes">
          {savedCauses === null ? (
            <p className="text-sm text-slate-400 font-medium animate-pulse">Loading your causes...</p>
          ) : causesLoadError ? (
            <Feedback kind="error">Could not load your causes. Please refresh the page.</Feedback>
          ) : editingCauses ? (
            /* Expanded: full tile picker */
            <>
              <div className="flex items-start justify-between gap-4 mb-6">
                <p className="text-sm text-slate-600 font-medium">
                  Choose up to 4 organizations for your monthly giving to support.
                </p>
                <button
                  onClick={() => setRequestOpen(true)}
                  className="inline-flex items-center gap-1.5 text-[0.625rem] font-black uppercase tracking-widest text-indigo-600 hover:text-indigo-800 transition-colors shrink-0 whitespace-nowrap"
                >
                  <PlusCircle size={12} /> Request an org
                </button>
              </div>
              <CharitySelector value={causesDraft} onChange={setCausesDraft} max={4} />
              <div className="mt-5 bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex items-start gap-2.5">
                <Info size={14} className="text-slate-400 shrink-0 mt-0.5" />
                <p className="text-[0.75rem] text-slate-600 font-medium leading-relaxed">
                  If you don't pick any causes, your donation is split evenly among all of our partner organizations.
                </p>
              </div>
              <div className="mt-5 flex items-center gap-3">
                <button
                  onClick={handleSaveCauses}
                  disabled={!causesDirty || causesSaving}
                  className="px-6 py-3 bg-indigo-900 text-white rounded-xl font-black uppercase tracking-widest text-[0.625rem] md:text-xs hover:bg-black transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {causesSaving ? 'Saving...' : 'Save Changes'}
                </button>
                <button
                  onClick={() => { setCausesDraft(savedCauses); setEditingCauses(false); }}
                  disabled={causesSaving}
                  className="text-[0.625rem] font-bold uppercase tracking-widest text-slate-400 hover:text-slate-600 transition-colors"
                >
                  Cancel
                </button>
              </div>
              {causesFeedback && <Feedback kind={causesFeedback.kind}>{causesFeedback.text}</Feedback>}
            </>
          ) : (
            /* Collapsed: just the selected orgs */
            <>
              {HIDE_PARTNER_IDENTITIES ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-2.5">
                  <Info size={15} className="text-slate-400 shrink-0 mt-0.5" />
                  <p className="text-xs md:text-[0.8125rem] text-slate-600 font-medium leading-relaxed">
                    Choosing your causes opens as soon as our partner organizations are announced.
                    Until then, your donation is split evenly among all of them.
                  </p>
                </div>
              ) : savedCauses.length === 0 ? (
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-start gap-2.5">
                  <Info size={15} className="text-slate-400 shrink-0 mt-0.5" />
                  <p className="text-xs md:text-[0.8125rem] text-slate-600 font-medium leading-relaxed">
                    You haven't picked any causes, so your donation is split evenly among all of our partner organizations.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden">
                  {savedCauses.map((slug) => {
                    const p = partners.find((x) => x.slug === slug);
                    if (!p) return null;
                    return (
                      <li key={slug} className="flex items-center gap-3 p-3.5 bg-white">
                        <CauseLogo partner={p} />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{p.name}</p>
                          <p className="text-[0.625rem] font-bold uppercase tracking-widest text-slate-400 mt-0.5">{p.category}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="mt-5 flex flex-wrap items-center gap-2">
                {!HIDE_PARTNER_IDENTITIES && (
                  <button
                    onClick={() => { setCausesDraft(savedCauses); setCausesFeedback(null); setEditingCauses(true); }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-indigo-200 text-indigo-700 text-[0.625rem] font-black uppercase tracking-widest hover:bg-indigo-50 hover:border-indigo-300 transition-colors"
                  >
                    <ArrowUpDown size={12} /> {savedCauses.length === 0 ? 'Choose causes' : 'Change causes'}
                  </button>
                )}
                <button
                  onClick={() => setRequestOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-200 text-slate-600 text-[0.625rem] font-black uppercase tracking-widest hover:bg-slate-50 hover:border-slate-300 transition-colors"
                >
                  <PlusCircle size={12} /> Request an organization
                </button>
              </div>

              {causesFeedback && <Feedback kind={causesFeedback.kind}>{causesFeedback.text}</Feedback>}
            </>
          )}
        </SectionCard>

        <RequestCauseModal open={requestOpen} onClose={() => setRequestOpen(false)} />

        {/* ============ EMAIL ============ */}
        <SectionCard icon={<Mail size={18} className="text-slate-400" />} title="Email Address">
          <p className="text-sm text-slate-600 font-medium mb-5">
            Signed in as <span className="font-bold text-slate-900">{user.email}</span>
          </p>
          <form onSubmit={handleEmailChange} className="space-y-3">
            <div>
              <label htmlFor="new-email" className="block text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">New Email</label>
              <input
                id="new-email"
                type="email"
                autoComplete="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className={inputClass}
                placeholder="new@example.com"
              />
            </div>
            <button
              type="submit"
              disabled={emailSubmitting}
              className="px-6 py-3 bg-indigo-900 text-white rounded-xl font-black uppercase tracking-widest text-[0.625rem] md:text-xs hover:bg-black transition-all disabled:opacity-70"
            >
              {emailSubmitting ? 'Sending...' : 'Update Email'}
            </button>
          </form>
          <p className="text-[0.625rem] text-slate-400 font-medium mt-3 leading-relaxed">
            For your security, we'll email a confirmation link to both your current and new address before anything changes.
          </p>
          {emailFeedback && <Feedback kind={emailFeedback.kind}>{emailFeedback.text}</Feedback>}
        </SectionCard>

        {/* ============ PASSWORD ============ */}
        <SectionCard icon={<Lock size={18} className="text-slate-400" />} title="Password">
          <form onSubmit={handlePasswordChange} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label htmlFor="account-new-password" className="block text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">New Password</label>
                <input
                  id="account-new-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputClass}
                  placeholder="At least 8 characters"
                />
              </div>
              <div>
                <label htmlFor="account-confirm-password" className="block text-[0.625rem] md:text-xs font-bold uppercase tracking-widest text-slate-500 mb-2">Confirm Password</label>
                <input
                  id="account-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputClass}
                  placeholder="Re-enter password"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={passwordSubmitting}
              className="px-6 py-3 bg-indigo-900 text-white rounded-xl font-black uppercase tracking-widest text-[0.625rem] md:text-xs hover:bg-black transition-all disabled:opacity-70"
            >
              {passwordSubmitting ? 'Saving...' : 'Change Password'}
            </button>
          </form>
          {passwordFeedback && <Feedback kind={passwordFeedback.kind}>{passwordFeedback.text}</Feedback>}
        </SectionCard>

        {/* ============ BILLING (Stripe-dependent, scaffolded) ============ */}
        <SectionCard icon={<CreditCard size={18} className="text-slate-400" />} title="Billing">
          <div className="space-y-3">
            {/*
              When Stripe goes live these buttons open a Stripe-hosted
              Customer Portal session (created by an edge function), so card
              details and receipts are handled entirely on Stripe's side.
            */}
            <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-3">
                <CreditCard size={16} className="text-slate-400" />
                <div>
                  <p className="text-sm font-bold text-slate-700">Payment Method</p>
                  <p className="text-[0.625rem] text-slate-400 font-medium">Update your card or bank securely via Stripe</p>
                </div>
              </div>
              <span className="text-[0.5625rem] font-black uppercase tracking-widest text-slate-400 bg-slate-200/60 px-2.5 py-1 rounded-full whitespace-nowrap">Coming Soon</span>
            </div>
            <div className="flex items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-100">
              <div className="flex items-center gap-3">
                <Receipt size={16} className="text-slate-400" />
                <div>
                  <p className="text-sm font-bold text-slate-700">Receipts</p>
                  <p className="text-[0.625rem] text-slate-400 font-medium">Download past contribution receipts</p>
                </div>
              </div>
              <span className="text-[0.5625rem] font-black uppercase tracking-widest text-slate-400 bg-slate-200/60 px-2.5 py-1 rounded-full whitespace-nowrap">Coming Soon</span>
            </div>
            <p className="text-[0.625rem] text-slate-400 font-medium leading-relaxed pt-1">
              Billing management becomes available when payment processing goes live. Payment details are handled exclusively by Stripe — they never touch our servers.
            </p>

            {/* Cancel — kept out of the Membership card entirely, all the way
                at the bottom here so it's never the first thing a member sees. */}
            {subscriptions && subscriptions.filter((s) => s.status === 'active').length > 0 && (
              <div className="pt-5 mt-2 border-t border-slate-100 space-y-4">
                {subscriptions.filter((s) => s.status === 'active').map((sub) => {
                  const tierStyle = TIER_DISPLAY[sub.tier] || TIER_DISPLAY.silver;
                  return (
                    <div key={sub.id}>
                      {confirmCancelId === sub.id ? (
                        <div className="bg-red-50 border border-red-200 rounded-xl p-4 animate-in fade-in">
                          <p className="text-xs font-bold text-red-700 mb-1">Cancel your {sub.tier} membership?</p>
                          <p className="text-[0.6875rem] text-red-600/80 font-medium leading-relaxed mb-3">
                            You won't be charged again. Any drawing you've already paid for still counts.
                          </p>
                          <div className="flex gap-2">
                            <button
                              onClick={() => handleCancel(sub.id)}
                              disabled={cancellingId === sub.id}
                              className="px-4 py-2 bg-red-600 text-white rounded-lg text-[0.625rem] font-black uppercase tracking-widest hover:bg-red-700 transition-colors disabled:opacity-60"
                            >
                              {cancellingId === sub.id ? 'Cancelling...' : 'Yes, Cancel'}
                            </button>
                            <button
                              onClick={() => setConfirmCancelId(null)}
                              disabled={cancellingId === sub.id}
                              className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded-lg text-[0.625rem] font-black uppercase tracking-widest hover:bg-slate-50 transition-colors"
                            >
                              Keep Membership
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-3">
                          <p className="text-[0.625rem] text-slate-400 font-medium">
                            Want to leave your <span className="font-bold">{sub.tier}</span> circle?
                          </p>
                          <button
                            onClick={() => {
                              setCancelFeedback(null);
                              // Tiers with a lower option get the retention modal first;
                              // Silver (nothing lower to offer) goes straight to confirm.
                              if (tierStyle.price > 250) setCancelModalId(sub.id);
                              else setConfirmCancelId(sub.id);
                            }}
                            className="text-[0.5625rem] font-bold uppercase tracking-widest text-slate-400 hover:text-red-600 transition-colors shrink-0"
                          >
                            Cancel membership
                          </button>
                        </div>
                      )}

                      {/* Retention modal — a single, dismissible offer to downgrade
                          instead of leaving. Cancel stays one obvious click, so this
                          offers an alternative rather than obstructing the exit. */}
                      {cancelModalId === sub.id && (
                        <div
                          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-sm animate-in fade-in duration-150"
                          role="dialog"
                          aria-modal="true"
                          aria-label="Cancel membership"
                          onClick={() => setCancelModalId(null)}
                        >
                          <div
                            className="relative bg-white rounded-2xl md:rounded-3xl shadow-2xl max-w-md w-full p-6 md:p-8 animate-in zoom-in-95 duration-200"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              onClick={() => setCancelModalId(null)}
                              aria-label="Close"
                              className="absolute top-4 right-4 text-slate-300 hover:text-slate-500 transition-colors"
                            >
                              <X size={18} />
                            </button>

                            <h3 className="text-xl md:text-2xl font-semibold text-indigo-950 tracking-tight mb-3 pr-6">Before you go</h3>
                            <p className="text-sm text-slate-600 font-medium leading-relaxed mb-5">
                              Prefer to lower your monthly contribution instead of leaving? You can move to a lower tier and stay in a circle for less each month.
                            </p>

                            <button
                              onClick={() => {
                                setCancelModalId(null);
                                setChangePlanId(sub.id);
                                setPendingTier(null);
                                document.getElementById(`membership-${sub.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                              }}
                              className="w-full py-3.5 bg-indigo-900 text-white rounded-xl font-black uppercase tracking-widest text-xs hover:bg-black transition-colors flex items-center justify-center gap-2"
                            >
                              <ArrowUpDown size={14} /> See lower plans
                            </button>

                            <div className="my-4 flex items-center gap-3">
                              <div className="flex-grow h-px bg-slate-100"></div>
                              <span className="text-[0.5625rem] font-bold uppercase tracking-widest text-slate-300">or</span>
                              <div className="flex-grow h-px bg-slate-100"></div>
                            </div>

                            <p className="text-[0.6875rem] text-slate-500 font-medium leading-relaxed mb-3 text-center">
                              Cancelling stops future monthly contributions. Any drawing you've already paid for still counts.
                            </p>
                            <button
                              onClick={() => handleCancel(sub.id)}
                              disabled={cancellingId === sub.id}
                              className="w-full py-3 bg-white border border-slate-200 text-slate-600 rounded-xl font-black uppercase tracking-widest text-[0.625rem] hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors disabled:opacity-60"
                            >
                              {cancellingId === sub.id ? 'Cancelling...' : 'Cancel my membership'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            {cancelFeedback && <Feedback kind={cancelFeedback.kind}>{cancelFeedback.text}</Feedback>}
          </div>
        </SectionCard>

        <p className="text-[0.625rem] text-slate-400 font-medium text-center flex items-center justify-center gap-1.5">
          <User size={11} /> Need help? <Link to="/contact" className="underline hover:text-slate-600 transition-colors">Contact support</Link>
        </p>
      </div>
      <Footer />
    </div>
  );
};

export default AccountPage;
