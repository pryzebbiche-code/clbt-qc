/**
 * Émulation minimale du client Supabase (sous-ensemble utilisé par prepareCommit) exécutant du SQL
 * sur PostgreSQL local avec le rôle « authenticated » et le claim JWT de l'utilisateur : la RLS réelle s'applique.
 * Outil de test uniquement.
 */
import type { Pool } from 'pg';

type Filter = { sql: string; vals: unknown[] };
const FK: Record<string, string> = { control_lots: 'control_lot_id', parameters: 'parameter_id', analytical_runs: 'run_id' };

class Query implements PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }> {
  private filters: Filter[] = []; private orders: string[] = []; private lim: [number, number] | null = null; private single = false;
  constructor(private run: (sql: string, vals: unknown[]) => Promise<unknown[]>, private table: string, private cols = '*') {}
  select(cols: string) { this.cols = cols; return this; }
  private add(sql: string, ...vals: unknown[]) { this.filters.push({ sql, vals }); return this; }
  eq(c: string, v: unknown) { return this.add(`t.${c} = $?`, v); }
  is(c: string, v: null) { return this.add(`t.${c} is ${v === null ? 'null' : 'not null'}`); }
  in(c: string, v: unknown[]) { return this.add(`t.${c} = any($?)`, v); }
  gte(c: string, v: unknown) { return this.add(`t.${c} >= $?`, v); }
  not(c: string, op: string, v: unknown) { return op === 'is' && v === null ? this.add(`t.${c} is not null`) : this; }
  order(c: string) { this.orders.push(`t.${c}`); return this; }
  range(a: number, b: number) { this.lim = [a, b]; return this; }
  maybeSingle() { this.single = true; return this; }
  private build() {
    const parts: string[] = []; const embeds: string[] = [];
    for (const raw of this.cols.split(/,(?![^(]*\))/)) {
      const m = raw.match(/^(\w+)\(([^)]*)\)$/);
      if (m) embeds.push(`(select json_build_object(${m[2].split(',').map((c) => `'${c}', e.${c}`).join(',')}) from public.${m[1]} e where e.id = t.${FK[m[1]]}) as ${m[1]}`);
      else parts.push(raw === '*' ? 't.*' : `t.${raw}`);
    }
    let i = 0; const ordered: unknown[] = [];
    const where = this.filters.map((f) => { f.vals.forEach((v) => ordered.push(v)); return f.sql.replace(/\$\?/g, () => `$${++i}`); });
    let sql = `select ${[...parts, ...embeds].join(', ')} from public.${this.table} t`;
    if (where.length) sql += ` where ${where.join(' and ')}`;
    if (this.orders.length) sql += ` order by ${this.orders.join(', ')}`;
    if (this.lim) sql += ` offset ${this.lim[0]} limit ${this.lim[1] - this.lim[0] + 1}`;
    return { sql, vals: ordered };
  }
  then<A, B>(ok?: ((v: { data: unknown; error: { message: string; code?: string } | null }) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null) {
    const { sql, vals } = this.build();
    return this.run(sql, vals).then((rows) => ({ data: this.single ? (rows[0] ?? null) : rows, error: null }), (e: { message: string; code?: string }) => ({ data: null, error: { message: e.message, code: e.code } })).then(ok, ko);
  }
}

export function fakeClient(pool: Pool, userId: string | null, role: 'authenticated' | 'service_role' = 'authenticated') {
  const run = async (sql: string, vals: unknown[]) => {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query(`set local role ${role}`);
      if (userId) await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId]);
      const r = await c.query(sql, vals);
      await c.query('commit');
      return r.rows;
    } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
  };
  return {
    from: (t: string) => new Query(run, t),
    rpc: async (fn: string, args: Record<string, unknown>) => {
      const keys = Object.keys(args);
      try {
        const rows = await run(`select * from public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')})`, keys.map((k) => (typeof args[k] === 'object' && args[k] !== null ? JSON.stringify(args[k]) : args[k])));
        const r = rows as Record<string, unknown>[];
        return { data: r.length === 1 && Object.keys(r[0]).length === 1 && fn in r[0] ? r[0][fn] : r.length === 1 ? r[0] : r, error: null };
      } catch (e) { const x = e as { message: string; code?: string }; return { data: null, error: { message: x.message, code: x.code } }; }
    },
  };
}
