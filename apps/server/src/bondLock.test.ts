import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import { Pool, type PoolClient } from 'pg';
import request from 'supertest';
import type { Bond, Campaign, Membership } from '@asohav/shared';

// withBondLock() against a real Postgres (#168). bond.test.ts mocks it, so the row lock itself was
// only ever read, never run. CI's `test` job starts the runner's own Postgres and sets
// BOND_LOCK_DATABASE_URL; without that variable these tests are skipped. It is a name of its own,
// never DATABASE_URL, and every query runs in a schema this file creates and drops, so the tests
// can't touch the app's own tables wherever they are pointed.
const SCHEMA = 'bond_lock_test';

const testUrl = vi.hoisted(() => {
  const raw = process.env.BOND_LOCK_DATABASE_URL;
  if (!raw) return null;
  const url = new URL(raw);
  url.searchParams.set('options', '-c search_path=bond_lock_test');
  // pgPool.ts reads this when it is first imported, below.
  process.env.DATABASE_URL = url.toString();
  return url.toString();
});

vi.mock('./repo.js', async (importOriginal) => {
  const actual = testUrl ? await importOriginal<typeof import('./repo.js')>() : {};
  return { ...actual, getCampaign: vi.fn(), getLibrary: vi.fn(), membershipFor: vi.fn() };
});

const campaign: Campaign = { Id: 'cm-1', Name: 'The Long Road South', GmUserId: 'u-mike', CreatedAt: '2026-01-01T00:00:00Z', Status: 'Active' };
const PLAYERS: Record<string, string> = { 'u-ryan': 'ch-ember', 'u-lena': 'ch-matryoshka' };

function makeBond(overrides: Partial<Bond> = {}): Bond {
  return {
    Id: 'bd-1',
    CampaignId: 'cm-1',
    CharacterAId: 'ch-ember',
    CharacterBId: 'ch-matryoshka',
    BondTrack: 0,
    BondLevel: 0,
    ConnectionTag: '',
    BondMoves: [],
    PendingChange: { Id: 'pc-1', ProposedBy: 'ch-ember', Type: 'MarkBond', Payload: { Delta: 1 }, Note: '', ProposedAt: '2026-01-01T00:00:00Z' },
    History: [],
    UpdatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

describe.skipIf(!testUrl)('withBondLock against a real Postgres', () => {
  let db: Pool;
  let repo: typeof import('./repo.js');
  let pgPool: Pool;
  let app: express.Express;

  beforeAll(async () => {
    db = new Pool({ connectionString: testUrl!, ssl: { rejectUnauthorized: false } });
    await db.query(`drop schema if exists ${SCHEMA} cascade`);
    await db.query(`create schema ${SCHEMA}`);
    // The columns withBondLock() reads and writes, with the types the migrations give them.
    await db.query(`create table ${SCHEMA}.bonds (id text primary key, data jsonb not null, updated_at timestamptz not null default now())`);

    repo = await import('./repo.js');
    ({ pgPool } = await import('./pgPool.js'));
    const { bondRouter } = await import('./routes/bond.js');
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      const id = String(req.headers['x-test-user']);
      req.user = { id, name: id, email: `${id}@asohav.dev`, isAdmin: false };
      next();
    });
    app.use('/campaigns/:campaignId/bonds', bondRouter);
  });

  afterAll(async () => {
    await db.query(`drop schema if exists ${SCHEMA} cascade`);
    await Promise.all([db.end(), pgPool.end()]);
  });

  beforeEach(async () => {
    vi.mocked(repo.getCampaign).mockResolvedValue(campaign);
    vi.mocked(repo.getLibrary).mockResolvedValue({ settings: { BondTrackLength: 5 } } as never);
    vi.mocked(repo.membershipFor).mockImplementation(
      async (_campaignId, userId) => ({ Id: `mb-${userId}`, UserId: userId, CampaignId: 'cm-1', Role: 'Player', CharacterId: PLAYERS[userId] }) as Membership,
    );
    await db.query('delete from bonds');
  });

  async function store(bond: Bond) {
    await db.query('insert into bonds (id, data) values ($1, $2)', [bond.Id, JSON.stringify(bond)]);
  }

  async function stored(): Promise<Bond> {
    return (await db.query<{ data: Bond }>("select data from bonds where id = 'bd-1'")).rows[0].data;
  }

  /** Resolves once `count` connections are really stopped on a lock, so each race below is one. */
  async function untilWaiting(count: number) {
    await vi.waitFor(
      async () => {
        const { rows } = await db.query<{ n: number }>(
          "select count(*)::int as n from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'",
        );
        expect(rows[0].n).toBe(count);
      },
      { timeout: 3000, interval: 20 },
    );
  }

  /** Starts every request while the row is held, lets go once all of them are waiting for it, and
   *  returns their responses: the closest two requests can come to landing together. */
  async function race(...requests: { user: string; action: string; body?: object }[]) {
    const holder: PoolClient = await db.connect();
    try {
      await holder.query('begin');
      await holder.query("select 1 from bonds where id = 'bd-1' for update");
      const running = requests.map(({ user, action, body }) =>
        request(app).post(`/campaigns/cm-1/bonds/bd-1/${action}`).set('x-test-user', user).send(body ?? {}).then((res) => res),
      );
      // Nothing can answer while the row is held, so an answer here is a refusal to report as such.
      const early = Promise.race(running).then((res) => {
        throw new Error(`answered ${res.status} before the row was free: ${res.text}`);
      });
      early.catch(() => {});
      await Promise.race([untilWaiting(requests.length), early]);
      await holder.query('commit');
      return await Promise.all(running);
    } finally {
      await holder.query('rollback');
      holder.release();
    }
  }

  it('accepts a proposal once when two accepts arrive together', async () => {
    await store(makeBond());

    const responses = await race({ user: 'u-lena', action: 'accept' }, { user: 'u-lena', action: 'accept' });

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const bond = await stored();
    expect(bond.BondTrack).toBe(1);
    expect(bond.PendingChange).toBeNull();
    expect(bond.History.map((h) => h.Action)).toEqual(['accepted']);
  });

  it('keeps one outcome when an accept and a withdrawal arrive together', async () => {
    await store(makeBond());

    const [accept, withdraw] = await race({ user: 'u-lena', action: 'accept' }, { user: 'u-ryan', action: 'reject', body: { withdrawn: true } });

    expect([accept.status, withdraw.status].sort()).toEqual([200, 409]);
    const bond = await stored();
    const accepted = accept.status === 200;
    expect(bond.BondTrack).toBe(accepted ? 1 : 0);
    expect(bond.History.map((h) => h.Action)).toEqual([accepted ? 'accepted' : 'withdrawn']);
  });

  it('keeps both changes when both players spend Bond together', async () => {
    await store(makeBond({ BondTrack: 3, PendingChange: null }));

    const spend = { action: 'propose', body: { type: 'SpendBond', payload: { Delta: 1 } } };
    const responses = await race({ user: 'u-ryan', ...spend }, { user: 'u-lena', ...spend });

    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    const bond = await stored();
    expect(bond.BondTrack).toBe(1);
    expect(bond.History.map((h) => h.By).sort()).toEqual(['ch-ember', 'ch-matryoshka']);
  });

  it('saves nothing and lets the next writer through when a change is refused', async () => {
    await store(makeBond({ BondTrack: 2, PendingChange: null }));

    await expect(
      repo.withBondLock('bd-1', (bond) => {
        bond.BondTrack = 99;
        throw new Error('refused');
      }),
    ).rejects.toThrow('refused');
    expect((await stored()).BondTrack).toBe(2);

    const next = await repo.withBondLock('bd-1', (bond) => { bond.BondTrack += 1; });
    expect(next?.bond.BondTrack).toBe(3);
    expect((await stored()).BondTrack).toBe(3);
  });

  it('answers null for a Bond that does not exist', async () => {
    expect(await repo.withBondLock('bd-none', () => {})).toBeNull();
  });
});
