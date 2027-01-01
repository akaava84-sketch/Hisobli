import dotenv from 'dotenv';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

dotenv.config();

declare global {
  var _postgresPool: Pool | undefined;
}

export const isSqlConfigured = Boolean(
  process.env['SQL_HOST']?.trim() &&
    process.env['SQL_DB_NAME']?.trim() &&
    process.env['SQL_USER']?.trim(),
);

export const createPool = () => {
  if (!isSqlConfigured) return null;
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

type DrizzleDb = ReturnType<typeof drizzle<typeof schema>>;

let dbInstance: DrizzleDb;
if (isSqlConfigured) {
  try {
    const pool = createPool();
    dbInstance = drizzle(pool!, { schema });
  } catch (err) {
    console.warn('[AI Studio] Database initialization failed — using in-memory fallback', err);
    dbInstance = new Proxy({} as DrizzleDb, {
      get: () => {
        throw new Error('Database not connected');
      },
    });
  }
} else {
  console.warn('[AI Studio] PostgreSQL env vars not configured — using in-memory fallback');
  dbInstance = new Proxy({} as DrizzleDb, {
    get: () => {
      throw new Error('Database not connected');
    },
  });
}

export const db = dbInstance;
