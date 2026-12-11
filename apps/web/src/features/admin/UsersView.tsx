import { useState } from 'react';
import type { AdminUserRow } from '@asohav/shared';
import { ConfirmModal } from '../../components/ConfirmModal.js';
import shared from './adminShared.module.css';
import styles from './UsersView.module.css';
import { Timestamp } from '../../components/Timestamp.js';

/** Account management: list Supabase Auth users joined with their `profiles` row, grant or revoke
 * content-admin, and trigger a password reset. Your own row has no admin toggle — the server
 * refuses it too, so the last admin can't lock everyone out. There's no outbound email configured for this app (Resend carries invites only — see `docs/architecture/campaign-lifecycle.md`), so
 * "reset" doesn't send anything itself — it generates a one-time recovery link the admin copies
 * and relays to the account holder. Deliberately no way to type or set a password directly here. */
export function UsersView({
  users,
  currentUserId,
  onResetPassword,
  onSetAdmin,
}: {
  users: AdminUserRow[];
  currentUserId: string;
  onResetPassword: (id: string) => Promise<string>;
  onSetAdmin: (id: string, isAdmin: boolean) => Promise<void>;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmAdmin, setConfirmAdmin] = useState<AdminUserRow | null>(null);
  const [linkFor, setLinkFor] = useState<{ id: string; link: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function reset(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const link = await onResetPassword(id);
      setLinkFor({ id, link });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't generate a reset link. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  async function applyAdmin(u: AdminUserRow) {
    setConfirmAdmin(null);
    setBusyId(u.Id);
    setError(null);
    try {
      await onSetAdmin(u.Id, !u.IsAdmin);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't change admin status. Try again.");
    } finally {
      setBusyId(null);
    }
  }

  function copyLink(link: string) {
    navigator.clipboard?.writeText(link).catch(() => {});
  }

  return (
    <div>
      <h2 className={shared.viewTitle}>Users</h2>
      <p className={shared.viewIntro}>
        Every account, from Supabase Auth. Passwords can't be set here — "Reset password" generates a one-time recovery link to relay to the account holder.
      </p>
      {error && <p className={styles.error}>{error}</p>}
      <div className={styles.list}>
        {users.map((u) => (
          <div key={u.Id} className={styles.row}>
            <div className={styles.identity}>
              <span className={styles.name}>{u.Name}</span>
              {u.IsAdmin && <span className={styles.adminBadge}>Content admin</span>}
              <span className={`wrap-anywhere ${styles.email}`}>{u.Email}</span>
              <span className={styles.meta}>
                Last sign-in: {u.LastSignInAt ? <Timestamp value={u.LastSignInAt} mode="relative" /> : 'never'}
              </span>
            </div>
            {u.Id !== currentUserId && (
              <button className={`tap-inline ${styles.resetButton}`} disabled={busyId === u.Id} onClick={() => setConfirmAdmin(u)}>
                {u.IsAdmin ? 'Revoke admin' : 'Grant admin'}
              </button>
            )}
            <button className={`tap-inline ${styles.resetButton}`} disabled={busyId === u.Id} onClick={() => reset(u.Id)}>
              {busyId === u.Id ? 'Generating…' : 'Reset password'}
            </button>
            {linkFor?.id === u.Id && (
              <div className={styles.linkBox}>
                <span className={`wrap-anywhere ${styles.linkText}`}>{linkFor.link}</span>
                <button className={`tap-inline ${styles.copyButton}`} onClick={() => copyLink(linkFor.link)}>
                  Copy
                </button>
              </div>
            )}
          </div>
        ))}
        {users.length === 0 && <p className={styles.empty}>No accounts yet.</p>}
      </div>
      {confirmAdmin && (
        <ConfirmModal
          title={confirmAdmin.IsAdmin ? 'Revoke admin?' : 'Grant admin?'}
          body={
            confirmAdmin.IsAdmin
              ? `${confirmAdmin.Name} will lose access to the Content Admin panel, and can no longer edit the library or manage accounts.`
              : `${confirmAdmin.Name} will be able to edit the shared library, reset the library, and manage every account and campaign.`
          }
          confirmLabel={confirmAdmin.IsAdmin ? 'Revoke admin' : 'Grant admin'}
          onConfirm={() => applyAdmin(confirmAdmin)}
          onCancel={() => setConfirmAdmin(null)}
        />
      )}
    </div>
  );
}
