// apps/frontend/drizzle.config.ts
import * as dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });

import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.SQLITE_PATH || '.data/cerulea.sqlite',
  },
  verbose: true,
  strict: true,
});
