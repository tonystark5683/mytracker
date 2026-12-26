/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';
import type { HealthDb } from '../store';

type Param = string | number | null;

/** expo-sqlite's async API on top of Node's built-in SQLite, for tests on the PC. */
export function nodeDb(): HealthDb {
  const d = new DatabaseSync(':memory:');
  const args = (params: Param[]) => params as (string | number | null)[];
  const db: HealthDb = {
    execAsync: async (sql) => {
      d.exec(sql);
    },
    runAsync: async (sql, ...params) => {
      const r = d.prepare(sql).run(...args(params));
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    getAllAsync: async <T>(sql: string, ...params: Param[]) => d.prepare(sql).all(...args(params)) as T[],
    getFirstAsync: async <T>(sql: string, ...params: Param[]) => (d.prepare(sql).get(...args(params)) as T | undefined) ?? null,
    withTransactionAsync: async (task) => {
      d.exec('BEGIN');
      try {
        await task();
        d.exec('COMMIT');
      } catch (e) {
        d.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return db;
}
