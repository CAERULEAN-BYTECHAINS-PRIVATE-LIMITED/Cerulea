import { defineConfig } from 'drizzle-kit';
import path from 'path';

export default defineConfig({
  schema: './src/db/schema.ts',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.DRIZZLE_SQLITE_PATH || path.resolve(process.cwd(), '.data', 'cerulea.sqlite'),
  },
  verbose: true,
  strict: true,
});
