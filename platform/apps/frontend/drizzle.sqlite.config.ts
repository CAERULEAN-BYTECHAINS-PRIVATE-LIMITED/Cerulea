import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  schema: './src/db/schema.ts',
  dialect: 'sqlite',
  dbCredentials: {
    url: process.env.DRIZZLE_SQLITE_PATH || './.data/cerulea.sqlite',
  },
  verbose: true,
  strict: true,
});
