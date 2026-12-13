import { Pool, types } from 'pg';
types.setTypeParser(1082, value => value);
import dotenv from 'dotenv';
import { transactionContext } from './transaction';

dotenv.config({ path: '../.env' });

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

// pg removes failed idle clients before emitting this event. Without a listener,
// the event terminates the API process instead of allowing a later reconnect.
pool.on('error', () => {
  console.error('The database pool discarded a failed idle connection.');
});

export const query = (text: string, params?: any[]) => (transactionContext.getStore() || pool).query(text, params);

export default pool;
