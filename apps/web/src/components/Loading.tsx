import styles from './Loading.module.css';

/** The one "Loading…" (0.89.0, #239). Every page, route and lazy panel waits with this, so a wait
 *  looks and announces the same everywhere. It sits on the page background, not a panel, so its
 *  ink is the on-ground tone in both appearances; LoadFailed is its counterpart when the load fails.
 *
 *  - `page`: centred in the viewport (signing in, a sheet still loading).
 *  - `section` (default): a page whose data is still on its way.
 *  - `inline`: a lazy panel's Suspense fallback, inside a section. */
export function Loading({
  variant = 'section',
  className,
}: {
  variant?: 'page' | 'section' | 'inline';
  className?: string;
}) {
  return (
    <div role="status" className={`${styles.loading} ${styles[variant]}${className ? ` ${className}` : ''}`}>
      Loading…
    </div>
  );
}
