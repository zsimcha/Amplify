import React, { useState, useEffect, useRef } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { supabase } from './lib/supabase';
import HomePage from './pages/HomePage';
import HowItWorksPage from './pages/HowItWorksPage';
import AboutPage from './pages/AboutPage';
import GrantPage from './pages/GrantPage';
import FaqPage from './pages/FaqPage';
import CirclesPage from './pages/CirclesPage';
import CheckoutPage from './pages/CheckoutPage';
import ContactPage from './pages/ContactPage';
import LoginPage from './pages/LoginPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import EmailConfirmedPage from './pages/EmailConfirmedPage';
import AccountPage from './pages/AccountPage';
import AdminPage from './pages/admin/AdminPage';
import NotFoundPage from './pages/NotFoundPage';
import { AuthProvider } from './context/AuthContext';
import { TIER_DATA } from './data/tierData';
import RulesContent from './components/RulesContent';
import DrawingAddendumContent from './components/DrawingAddendumContent';
import PrivacyPolicyContent from './components/PrivacyPolicyContent';
import TermsContent from './components/TermsContent';
import ReferralProgramContent from './components/ReferralProgramContent';
import DisclosuresContent from './components/DisclosuresContent';
import WinnersListContent from './components/WinnersListContent';
import DrawingSchedule from './components/DrawingSchedule';
import SecondaryNavbar from './components/layout/SecondaryNavbar';
import Footer from './components/layout/Footer';

const LegalPageLayout = ({ title, children }) => (
  <div className="min-h-screen bg-slate-100 font-sans text-slate-900 selection:bg-indigo-100 flex flex-col">
    <SecondaryNavbar />
    <main className="flex-grow py-8 md:py-16 px-4 md:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl md:rounded-3xl shadow-sm border border-slate-200 px-6 py-10 md:px-14 md:py-16">
        {title && (
          <header className="mb-10 md:mb-14 pb-8 border-b border-slate-200">
            <p className="text-[0.625rem] md:text-xs font-bold uppercase tracking-[0.3em] text-indigo-600 mb-3">Legal</p>
            <h1 className="text-3xl md:text-5xl font-semibold text-indigo-950 tracking-tight leading-[1.05]">{title}</h1>
            {/* No shared "last updated" line here: each document states its
                own version and effective date in its first paragraph, and a
                single hard-coded date across all of them went stale the first
                time one document was revised without the others. */}
          </header>
        )}
        <div className="text-slate-700 font-medium leading-relaxed text-sm md:text-base">
          {children}
        </div>
      </div>
    </main>
    <Footer />
  </div>
);

// SCROLL FIX: Only scrolls to top on route change, ignores initial load (refreshing)
// Also skips when navigating to a hash so anchor scrolling works.
function ScrollToTop() {
  const { pathname, hash } = useLocation();
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (hash) return; // Let the destination page handle hash navigation
    window.scrollTo(0, 0);
  }, [pathname, hash]);

  return null;
}

// Per-route <title>, canonical URL, and indexing hint. index.html ships one
// static title and a canonical pointing at the homepage; left alone, every
// route would tell search engines it is a duplicate of "/", and every browser
// tab and history entry would read just "Amplify".
const SITE_ORIGIN = 'https://amplifygive.com';
const ROUTE_TITLES = {
  '/': 'Amplify',
  '/how-it-works': 'How It Works | Amplify',
  '/about': 'About | Amplify',
  '/causes': 'Our Causes | Amplify',
  '/faq': 'FAQ | Amplify',
  '/circles': 'Circles & Prizes | Amplify',
  '/checkout': 'Join Your Circle | Amplify',
  '/contact': 'Contact | Amplify',
  '/login': 'Sign In | Amplify',
  '/reset-password': 'Reset Password | Amplify',
  '/welcome': 'Email Confirmed | Amplify',
  '/account': 'My Account | Amplify',
  '/admin': 'Admin | Amplify',
  '/rules': 'Official Rules | Amplify',
  '/privacy': 'Privacy Policy | Amplify',
  '/terms': 'Terms of Use | Amplify',
  '/disclosures': 'Charitable Solicitation Disclosures | Amplify',
  '/winners': 'Winners List | Amplify',
  '/referral': 'Referral Program Terms | Amplify',
};
// Account-specific or transactional pages have no business in search results.
// Neither do the three pages that exist only because the legal documents cite
// their URLs and aren't linked from the site yet (the referral program hasn't
// launched; disclosures and the winners list are "coming soon" stubs).
const NOINDEX_ROUTES = new Set([
  '/checkout', '/login', '/reset-password', '/welcome', '/account', '/admin',
  '/referral', '/disclosures', '/winners',
]);

function RouteMeta() {
  const { pathname } = useLocation();

  useEffect(() => {
    const path = pathname.replace(/\/+$/, '') || '/';
    const known = Object.hasOwn(ROUTE_TITLES, path);
    document.title = known ? ROUTE_TITLES[path] : 'Page Not Found | Amplify';

    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.setAttribute('href', `${SITE_ORIGIN}${path}`);

    let robots = document.querySelector('meta[name="robots"]');
    if (!known || NOINDEX_ROUTES.has(path)) {
      if (!robots) {
        robots = document.createElement('meta');
        robots.setAttribute('name', 'robots');
        document.head.appendChild(robots);
      }
      robots.setAttribute('content', 'noindex');
    } else if (robots) {
      robots.remove();
    }
  }, [pathname]);

  return null;
}

const appData = {
  tierData: TIER_DATA,
  allCommunityNames: ["General"],
  communities: { "General": { members: 0, monthly: 0, silver: 0, gold: 0, diamond: 0 } }
};

function App() {
  const [appState, setAppData] = useState(appData);

  useEffect(() => {
    const fetchCommunities = async () => {
      const { data, error } = await supabase
        .from('communities')
        // Names only: community member counters stay private for now.
        .select('name')
        .order('name', { ascending: true });

      if (error) {
        console.error('Failed to fetch communities:', error);
        return;
      }
      if (!data) return;

      // Build the names array with "General" pinned to the top
      const otherNames = data
        .map(c => c.name)
        .filter(n => n !== 'General')
        .sort((a, b) => a.localeCompare(b));
      const allNames = ['General', ...otherNames];

      // Build the lookup map, ensuring General exists even if not in DB
      const communitiesMap = { 'General': { members: 0, monthly: 0, silver: 0, gold: 0, diamond: 0 } };
      data.forEach(c => {
        communitiesMap[c.name] = { members: 0, monthly: 0, silver: 0, gold: 0, diamond: 0 };
      });

      setAppData(prev => ({
        ...prev,
        allCommunityNames: allNames,
        communities: communitiesMap,
      }));
    };

    fetchCommunities();
  }, []);

  return (
    <AuthProvider>
    <Router>
      <ScrollToTop />
      <RouteMeta />
      <Routes>
        <Route path="/" element={<HomePage appData={appState} />} />
        
        <Route path="/how-it-works" element={<HowItWorksPage appData={appState} />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/causes" element={<GrantPage />} />
        {/* Old URL — kept as a redirect so existing links/bookmarks don't break. */}
        <Route path="/grant" element={<Navigate to="/causes" replace />} />
        <Route path="/faq" element={<FaqPage />} />
        <Route path="/circles" element={<CirclesPage appData={appState} />} />

        <Route path="/checkout" element={<CheckoutPage appData={appState} setAppData={setAppData} />} />
        <Route path="/contact" element={<ContactPage />} />

        <Route path="/login" element={<LoginPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/welcome" element={<EmailConfirmedPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/admin" element={<AdminPage />} />

        <Route path="/rules" element={<LegalPageLayout title="Official Sweepstakes Rules"><DrawingSchedule /><RulesContent /><DrawingAddendumContent /></LegalPageLayout>} />
        {/* The Official Rules themselves cite https://amplifygive.com/official-rules as their own
            canonical URL (Master Rules §1, §24, §25; Terms §9) — /rules is the actual route, so this
            alias keeps that citation from 404ing without duplicating the page under two routes. */}
        <Route path="/official-rules" element={<Navigate to="/rules" replace />} />
        <Route path="/privacy" element={<LegalPageLayout title="Privacy Policy"><PrivacyPolicyContent /></LegalPageLayout>} />
        <Route path="/terms" element={<LegalPageLayout title="Terms of Use"><TermsContent /></LegalPageLayout>} />
        <Route path="/disclosures" element={<LegalPageLayout title="Charitable Solicitation Disclosures"><DisclosuresContent /></LegalPageLayout>} />
        <Route path="/winners" element={<LegalPageLayout title="Winners List"><WinnersListContent /></LegalPageLayout>} />
        <Route path="/referral" element={<LegalPageLayout title="Referral Program Terms"><ReferralProgramContent /></LegalPageLayout>} />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Router>
    </AuthProvider>
  );
}

export default App;