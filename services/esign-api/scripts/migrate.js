import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import pg from 'pg';

const { Pool } = pg;
const pool = new Pool();
const migrationsDirectory = join(dirname(fileURLToPath(import.meta.url)), '..', 'migrations');

try {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS esign;
    CREATE TABLE IF NOT EXISTS esign.schema_migrations (
      name TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  const migrationFiles = (await readdir(migrationsDirectory))
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort();

  for (const name of migrationFiles) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const applied = await client.query(
        'SELECT 1 FROM esign.schema_migrations WHERE name = $1',
        [name]
      );
      if (applied.rowCount) {
        await client.query('COMMIT');
        continue;
      }
      const migration = await readFile(join(migrationsDirectory, name), 'utf8');
      await client.query(migration);
      await client.query('INSERT INTO esign.schema_migrations (name) VALUES ($1)', [name]);
      await client.query('COMMIT');
      console.log(`Applied eSign migration: ${name}`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
} catch (error) {
  console.error('eSign database migration failed:', error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
