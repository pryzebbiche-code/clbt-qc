import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { prepareCommit, QcInputError, type CommitInput } from '../../lib/qc/server-evaluate';
import { fakeClient } from './fake-supabase';
import type { SupabaseClient } from '@supabase/supabase-js';

// Test d'intégration moteur TypeScript ↔ RLS ↔ fonction transactionnelle qc_commit sur PostgreSQL local.
const url = process.env.INTEGRATION_DATABASE_URL;
const TECH = '22222222-0000-0000-0000-000000000001', TOX = '22222222-0000-0000-0000-000000000002';
const INSTR = 'aaaaaaaa-1111-0000-0000-000000000001', L1 = 'eeeeeeee-1111-0000-0000-000000000001', L2 = 'eeeeeeee-1111-0000-0000-000000000002';
let pool: Pool;
const day = (d: number) => new Date(Date.now() - (10 - d) * 86400000).toISOString();

async function commit(user: string, input: CommitInput) {
  const sb = fakeClient(pool, user) as unknown as SupabaseClient;
  const { payload, summary } = await prepareCommit(sb, input);
  const admin = fakeClient(pool, null, 'service_role');
  const r = await admin.rpc('qc_commit', { p_actor: user, p_payload: payload });
  if (r.error) throw new Error(r.error.message);
  return { commit: r.data as { run_id: string; run_status: string }, summary };
}

describe.skipIf(!url)('Intégration saisie → moteur → base', () => {
  beforeAll(() => { pool = new Pool({ connectionString: url }); });
  afterAll(async () => { await pool?.end(); });

  it('série conforme complète (2 niveaux)', async () => {
    const r = await commit(TECH, { instrument_id: INSTR, run_code: 'S1', run_at: day(1), entries: [{ control_level_id: L1, value: 60.5 }, { control_level_id: L2, value: 121 }] });
    expect(r.commit.run_status).toBe('conforming');
    expect(r.summary.map((s) => s.evaluation_status)).toEqual(['ok', 'ok']);
  });
  it('série incomplète', async () => {
    const r = await commit(TECH, { instrument_id: INSTR, run_code: 'S2', run_at: day(2), entries: [{ control_level_id: L1, value: 64.4 }] });
    expect(r.commit.run_status).toBe('incomplete');
    expect(r.summary[0].violations.map((v) => v.rule)).toContain('1_2s');
  });
  it('2_2s inter-séries détectée à partir de l’historique en base', async () => {
    const r = await commit(TECH, { instrument_id: INSTR, run_code: 'S3', run_at: day(3), entries: [{ control_level_id: L1, value: 64.6 }, { control_level_id: L2, value: 120 }] });
    const v = r.summary.find((s) => s.control_level_id === L1)!.violations.map((x) => x.rule);
    expect(v).toContain('2_2s'); expect(r.commit.run_status).toBe('rejected');
    const nc = await pool.query(`select count(*)::int n from non_conformities where run_id = $1`, [r.commit.run_id]);
    expect(nc.rows[0].n).toBe(1);
  });
  it('R_4s intra-série (L1 −2,5 ET ; L2 +2,5 ET)', async () => {
    const r = await commit(TECH, { instrument_id: INSTR, run_code: 'S4', run_at: day(4), entries: [{ control_level_id: L1, value: 55 }, { control_level_id: L2, value: 130 }] });
    expect(r.summary.find((s) => s.control_level_id === L2)!.violations.map((x) => x.rule)).toContain('R_4s');
  });
  it('doublon détecté (409) puis répétition sans écrasement', async () => {
    await expect(commit(TECH, { instrument_id: INSTR, run_code: 'S4', run_at: day(4), entries: [{ control_level_id: L1, value: 60 }] })).rejects.toMatchObject({ status: 409 });
    const r = await commit(TECH, { instrument_id: INSTR, run_code: 'S4', run_at: day(4), confirm_repeats: true, entries: [{ control_level_id: L1, value: 60 }] });
    expect(r.summary[0].is_repeat).toBe(true);
    const c = await pool.query(`select count(*)::int n from qc_results r join analytical_runs a on a.id = r.run_id where a.run_code = 'S4' and r.control_level_id = $1`, [L1]);
    expect(c.rows[0].n).toBe(2);
  });
  it('unité incompatible refusée', async () => {
    await expect(commit(TECH, { instrument_id: INSTR, run_code: 'S5', run_at: day(5), entries: [{ control_level_id: L1, value: 0.68, unit: 'mg/dL' }] })).rejects.toBeInstanceOf(QcInputError);
  });
  it('saisie rétrospective signalée', async () => {
    const r = await commit(TECH, { instrument_id: INSTR, run_code: 'S0', run_at: day(0), entries: [{ control_level_id: L1, value: 60 }, { control_level_id: L2, value: 120 }] });
    expect(r.summary[0].later_points).toBeGreaterThan(0);
    const a = await pool.query(`select count(*)::int n from alerts where kind = 'retrospective_entry' and run_id = $1`, [r.commit.run_id]);
    expect(a.rows[0].n).toBeGreaterThan(0);
  });
  it('RLS : un technicien de toxicologie ne voit pas les niveaux de biochimie', async () => {
    await expect(commit(TOX, { instrument_id: INSTR, run_code: 'X1', run_at: day(6), entries: [{ control_level_id: L1, value: 60 }] })).rejects.toMatchObject({ status: 403 });
  });
  it('contrôle qualitatif non conforme', async () => {
    const r = await commit(TOX, { instrument_id: 'aaaaaaaa-1111-0000-0000-000000000002', run_code: 'Q1', run_at: day(6), entries: [{ control_level_id: 'eeeeeeee-1111-0000-0000-000000000009', qualitative_value: 'positive' }] });
    expect(r.summary[0].evaluation_status).toBe('qualitative_fail'); expect(r.commit.run_status).toBe('rejected');
  });
  it('aucune cible approuvée avant la date de série', async () => {
    await expect(commit(TECH, { instrument_id: INSTR, run_code: 'OLD', run_at: new Date(Date.now() - 400 * 86400000).toISOString(), entries: [{ control_level_id: L1, value: 60 }] })).rejects.toBeInstanceOf(QcInputError);
  });
});
