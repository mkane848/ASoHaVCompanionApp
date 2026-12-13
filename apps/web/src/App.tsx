import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useIsRestoring } from '@tanstack/react-query';
import { isUnauthorized, useMe } from './lib/useMe.js';
import LoginPage from './pages/LoginPage.js';
import HomePage from './pages/HomePage.js';
import CharacterSheetPage from './pages/CharacterSheetPage.js';
import CampaignPage from './pages/CampaignPage.js';
import AppShell from './components/AppShell.js';
import { ErrorBoundary } from './components/ErrorBoundary.js';
import { Loading } from './components/Loading.js';

// Split out of the main bundle: Combat is only relevant mid-session, Content Admin's
// schema-driven CRUD (library editing, changelog, user/campaign management) is designer/admin-only,
// and character creation is a one-time-per-character screen — none belongs in the chunk every
// player downloads just to open their character sheet. CreateCharacterPage also pulls in
// zod and @tanstack/react-form, which otherwise ship to every player unconditionally
// (`docs/decisions.md` items 22 and 104; TechStackAudit.md D3/C3).
const CombatPage = lazy(() => import('./pages/CombatPage.js'));
const AdventuresPage = lazy(() => import('./pages/AdventuresPage.js'));
const WorldPage = lazy(() => import('./pages/WorldPage.js'));
const PartyPage = lazy(() => import('./pages/PartyPage.js'));
const SafetyToolsPage = lazy(() => import('./pages/SafetyToolsPage.js'));
const AdminPanelPage = lazy(() => import('./pages/AdminPanelPage.js'));
const CreateCharacterPage = lazy(() => import('./pages/CreateCharacterPage.js'));
const PrintSheetPage = lazy(() => import('./pages/PrintSheetPage.js'));
const PrintGmReferencePage = lazy(() => import('./pages/PrintGmReferencePage.js'));

// A first-time player following an emailed invite link may have to confirm their email address
// (a fresh Supabase Auth account, per the register() flow) in between landing here and actually
// being signed in — and Supabase's own confirmation-email redirect goes to whatever Site URL is
// configured for the project, which doesn't necessarily carry the `?invite=` query string they
// first arrived with. Stash it in sessionStorage the moment it's seen (0.37.0, Issue 17) so the
// code survives that round trip rather than being lost at exactly the moment a first-time player
// needs it to redeem the invite; restored once signed in if the URL has since lost it.
const PENDING_INVITE_KEY = 'asohav:pendingInviteCode';

export default function App() {
  const { data, isLoading, error } = useMe();
  // While the saved cache is being read back, useMe() reports neither loading nor data, which
  // would flash the sign-in screen (queryPersist.ts).
  const isRestoring = useIsRestoring();
  // Only the server saying 401 signs someone out. A network error over a saved or earlier copy of
  // ['me'] keeps them in, so the table can still read sheets on bad wifi.
  const authed = !!data && !isUnauthorized(error);
  const location = useLocation();

  useEffect(() => {
    const invite = new URLSearchParams(location.search).get('invite');
    if (invite) {
      try { sessionStorage.setItem(PENDING_INVITE_KEY, invite); } catch { /* ignore */ }
    }
  }, [location.search]);

  if (isLoading || isRestoring) {
    return (
      <Loading variant="page" />
    );
  }

  if (!authed) {
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  }

  let restoredInvite: string | null = null;
  if (location.pathname === '/' && !new URLSearchParams(location.search).get('invite')) {
    try {
      restoredInvite = sessionStorage.getItem(PENDING_INVITE_KEY);
      if (restoredInvite) sessionStorage.removeItem(PENDING_INVITE_KEY);
    } catch { /* ignore */ }
  }

  return (
    <AppShell me={data}>
      {/* Inside AppShell, so a page that fails to render still leaves the app bar (and its way
          out) on screen; around Suspense, so a lazy route whose chunk fails to load lands here
          too rather than blanking the page. See ErrorBoundary.tsx. */}
      <ErrorBoundary resetKey={location.pathname}>
        <Suspense fallback={<Loading />}>
          <Routes>
            {restoredInvite && <Route path="/" element={<Navigate to={`/?invite=${encodeURIComponent(restoredInvite)}`} replace />} />}
            <Route path="/" element={<HomePage me={data} />} />
            <Route path="/c/:campaignId" element={<CampaignPage me={data} />} />
            <Route path="/c/:campaignId/create-character" element={<CreateCharacterPage me={data} />} />
            <Route path="/c/:campaignId/sheet" element={<CharacterSheetPage />} />
            <Route path="/c/:campaignId/sheet/print" Component={PrintSheetPage} />
            <Route path="/c/:campaignId/gm-reference/print" Component={PrintGmReferencePage} />
            <Route path="/c/:campaignId/combat"element={<CombatPage me={data} />} />
            <Route path="/c/:campaignId/adventure" element={<AdventuresPage />} />
            <Route path="/c/:campaignId/world" element={<WorldPage />} />
            <Route path="/c/:campaignId/party" element={<PartyPage />} />
            <Route path="/c/:campaignId/safety" element={<SafetyToolsPage />} />
            {/* `:view/:id?` makes a record in Content Admin a real address — refreshable,
                shareable, and reachable from a Validation issue. `/admin` alone still works
                and lands on the panel's own default view. */}
            <Route path="/admin" element={<AdminPanelPage me={data} />} />
            <Route path="/admin/:view/:id?" element={<AdminPanelPage me={data} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </AppShell>
  );
}
