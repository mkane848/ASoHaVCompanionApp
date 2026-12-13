import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { MeResponse } from '@asohav/shared';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api.js';
import { clearUserQueries } from '../lib/queryCacheGate.js';
import styles from './AppShell.module.css';
import { Toast } from './Toast.js';
import { useToastStore } from '../store/toastStore.js';
import { useAppearanceStore } from '../store/appearanceStore.js';
import { APPEARANCES, isAppearanceId } from '../lib/appearances.js';

// Opened by one tap on "About" and read by almost nobody on a given visit, so it stays out of the
// first-load bundle (which has next to no headroom: the lazy printable-sheet route pays for itself here).
const AboutModal = lazy(() => import('./AboutModal.js').then((m) => ({ default: m.AboutModal })));

export default function AppShell({ me, children }: { me: MeResponse; children: ReactNode }) {
  const qc = useQueryClient();
  const barRef = useRef<HTMLDivElement>(null);
  const [aboutOpen, setAboutOpen] = useState(false);
  const toastMessage = useToastStore((s) => s.message);
  const toastTone = useToastStore((s) => s.tone);
  const dismissToast = useToastStore((s) => s.dismiss);
  const appearance = useAppearanceStore((s) => s.appearance);
  const setAppearance = useAppearanceStore((s) => s.setAppearance);

  /* Publish the bar's height as --app-bar-h. Content Admin's panes size
     themselves against it; that offset used to be hardcoded at 52px, which is
     wrong on narrow phones where the bar wraps and stands 93px tall. */
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const publish = () =>
      document.documentElement.style.setProperty('--app-bar-h', `${Math.round(el.getBoundingClientRect().height)}px`);
    publish();
    const ro = new ResizeObserver(publish);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className={styles.shell}>
      <div ref={barRef} className={`app-bar ${styles.bar}`}>
        <Link to="/" className={`app-bar__brand tap ${styles.brand}`}>
          <span className={styles.brandLong}>A Story of Heroes and Villains</span>
          <span className={styles.brandShort}>ASoHaV</span>
        </Link>
        {me.user.IsAdmin && (
          <Link to="/admin" className={`tap ${styles.navLink}`}>
            <span className={styles.adminLong}>Content Admin</span>
            <span className={styles.adminShort}>Admin</span>
          </Link>
        )}
        <button className={`tap ${styles.navButton}`} onClick={() => setAboutOpen(true)}>
          About
        </button>
        <label className={styles.appearanceField}>
          <span className={styles.appearanceLabel}>Appearance</span>
          <select
            className={`tap-inline ${styles.appearancePicker}`}
            value={appearance}
            onChange={(e) => {
              if (isAppearanceId(e.target.value)) setAppearance(e.target.value);
            }}
          >
            {APPEARANCES.map((a) => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
        </label>
        <span className={`app-bar__who ${styles.who}`}>
          {me.user.Name}
        </span>
        <button
          className={`tap ${styles.signOut}`}
          onClick={() => api.auth.logout().then(() => {
            // Shared devices: nothing of this player's stays in memory or localStorage.
            clearUserQueries(qc);
            return qc.resetQueries({ queryKey: ['me'] });
          })}
        >
          Sign out
        </button>
      </div>
      {children}
      {aboutOpen && (
        <Suspense fallback={null}>
          <AboutModal onClose={() => setAboutOpen(false)} />
        </Suspense>
      )}
      <Toast message={toastMessage} tone={toastTone} onDismiss={dismissToast} />
    </div>
  );
}

