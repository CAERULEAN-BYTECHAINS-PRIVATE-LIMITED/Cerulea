import { getPool } from '../../db/client';

/**
 * Per-project isolated PostgreSQL schema (`OPS-002`).
 * Each deployed project gets its own PostgreSQL schema (`proj_<projectId>`)
 * containing one real SQL table per Blueprint collection with its declared attributes.
 */

export interface CollectionFieldDef {
  name: string;
  type?: string;
}

export interface CollectionDef {
  name: string;
  fields?: CollectionFieldDef[];
}

export function safeIdent(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/^_+/, '');
  if (!cleaned) return 'col_item';
  const ident = /^[0-9]/.test(cleaned) ? `t_${cleaned}` : cleaned;
  return ident.slice(0, 63);
}

export function getProjectSchemaName(projectId: string): string {
  const cleaned = String(projectId || 'default')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/^_+/, '');
  return `proj_${cleaned || 'default'}`.slice(0, 63);
}

export function getProjectDbPath(projectId: string): string {
  return `postgres://schema/${getProjectSchemaName(projectId)}`;
}

function sqlTypeForField(rawType: unknown): string {
  const t =
    typeof rawType === 'string'
      ? rawType.toLowerCase()
      : rawType && typeof rawType === 'object'
        ? Object.keys(rawType as Record<string, unknown>)[0]?.toLowerCase() ?? 'text'
        : 'text';
  if (/^(int|integer|bigint|u8|u16|u32|u64|u128|i32|i64|bool|boolean)$/.test(t)) return 'BIGINT';
  if (/^(float|double|decimal|number|real)$/.test(t)) return 'DOUBLE PRECISION';
  return 'TEXT';
}

function toSqlValue(value: unknown): string | number | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

async function ensureProjectSchema(schemaName: string): Promise<void> {
  const pool = getPool();
  await pool.query(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS "${schemaName}"."_cerulea_meta" (
      collection  TEXT   PRIMARY KEY,
      table_name  TEXT   NOT NULL,
      fields_json TEXT   NOT NULL DEFAULT '[]',
      updated_at  BIGINT NOT NULL
    )
  `);
}

async function ensureTableAndColumns(
  schemaName: string,
  collectionName: string,
  fields: CollectionFieldDef[],
): Promise<string> {
  const pool = getPool();
  const tableName = safeIdent(collectionName);
  const colDefs: string[] = [
    `"_record_key" TEXT PRIMARY KEY`,
    `"_actor" TEXT NOT NULL DEFAULT 'system'`,
    `"_updated_at" BIGINT NOT NULL`,
  ];
  const seen = new Set<string>(['_record_key', '_actor', '_updated_at']);

  for (const f of fields) {
    const col = safeIdent(f.name);
    if (seen.has(col)) continue;
    seen.add(col);
    colDefs.push(`"${col}" ${sqlTypeForField(f.type)}`);
  }

  await pool.query(
    `CREATE TABLE IF NOT EXISTS "${schemaName}"."${tableName}" (${colDefs.join(', ')})`,
  );

  const existing = await pool.query<{ column_name: string }>(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2`,
    [schemaName, tableName],
  );
  const existingCols = new Set(existing.rows.map((r) => r.column_name.toLowerCase()));

  for (const f of fields) {
    const col = safeIdent(f.name);
    if (!existingCols.has(col)) {
      await pool.query(
        `ALTER TABLE "${schemaName}"."${tableName}" ADD COLUMN IF NOT EXISTS "${col}" ${sqlTypeForField(f.type)}`,
      );
      existingCols.add(col);
    }
  }

  await pool.query(
    `INSERT INTO "${schemaName}"."_cerulea_meta" (collection, table_name, fields_json, updated_at)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (collection) DO UPDATE SET
       table_name = EXCLUDED.table_name,
       fields_json = EXCLUDED.fields_json,
       updated_at = EXCLUDED.updated_at`,
    [collectionName, tableName, JSON.stringify(fields.map((f) => f.name)), Date.now()],
  );

  return tableName;
}

export function extractCollectionsFromBlueprint(
  blueprint: Record<string, any> | null | undefined,
  schemaEntities?: Array<{ name?: string; fields?: Array<{ name?: string; type?: string }> }> | null,
): CollectionDef[] {
  const map = new Map<string, Map<string, CollectionFieldDef>>();

  const addField = (colName: string, fieldName: string, type?: string) => {
    const key = colName.trim();
    if (!key || !fieldName.trim()) return;
    if (!map.has(key)) map.set(key, new Map());
    const fields = map.get(key)!;
    if (!fields.has(fieldName)) {
      fields.set(fieldName, { name: fieldName, type: type ?? 'String' });
    }
  };

  if (Array.isArray(blueprint?.collections)) {
    for (const c of blueprint.collections) {
      const name = String(c?.id ?? c?.name ?? '').trim();
      if (!name) continue;
      if (!map.has(name)) map.set(name, new Map());
      if (Array.isArray(c?.fields)) {
        for (const f of c.fields) {
          addField(name, String(f?.name ?? f?.id ?? ''), typeof f?.type === 'string' ? f.type : 'String');
        }
      }
    }
  }

  if (Array.isArray(schemaEntities)) {
    for (const e of schemaEntities) {
      const name = String(e?.name ?? '').trim();
      if (!name) continue;
      if (!map.has(name)) map.set(name, new Map());
      if (Array.isArray(e?.fields)) {
        for (const f of e.fields) {
          addField(name, String(f?.name ?? ''), f?.type);
        }
      }
    }
  }

  return Array.from(map.entries()).map(([name, fieldMap]) => ({
    name,
    fields: Array.from(fieldMap.values()),
  }));
}

/** Creates PostgreSQL schema `proj_<projectId>` and real SQL tables for every Blueprint/schema collection. */
export async function provisionProjectDb(
  projectId: string,
  collections: CollectionDef[],
): Promise<{ dbPath: string; tables: string[] }> {
  const schemaName = getProjectSchemaName(projectId);
  await ensureProjectSchema(schemaName);
  const tables: string[] = [];
  for (const col of collections) {
    tables.push(await ensureTableAndColumns(schemaName, col.name, col.fields ?? []));
  }
  return { dbPath: getProjectDbPath(projectId), tables };
}

/** Inserts or updates a live record inside `proj_<projectId>`'s collection table. */
export async function upsertProjectDbRecord(
  projectId: string,
  collection: string,
  recordKey: string,
  data: Record<string, unknown>,
  actor: string,
): Promise<void> {
  const schemaName = getProjectSchemaName(projectId);
  await ensureProjectSchema(schemaName);
  const fields: CollectionFieldDef[] = Object.keys(data).map((k) => ({ name: k, type: 'String' }));
  const tableName = await ensureTableAndColumns(schemaName, collection, fields);

  const cols = ['"_record_key"', '"_actor"', '"_updated_at"'];
  const vals: Array<string | number | null> = [recordKey, actor, Date.now()];
  const updates = ['"_actor" = EXCLUDED."_actor"', '"_updated_at" = EXCLUDED."_updated_at"'];

  const used = new Set<string>(['_record_key', '_actor', '_updated_at']);
  for (const [k, v] of Object.entries(data)) {
    const col = safeIdent(k);
    if (used.has(col)) continue;
    used.add(col);
    cols.push(`"${col}"`);
    vals.push(toSqlValue(v));
    updates.push(`"${col}" = EXCLUDED."${col}"`);
  }

  const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
  await getPool().query(
    `INSERT INTO "${schemaName}"."${tableName}" (${cols.join(', ')}) VALUES (${placeholders})
     ON CONFLICT ("_record_key") DO UPDATE SET ${updates.join(', ')}`,
    vals,
  );
}

export async function deleteProjectDbRecord(
  projectId: string,
  collection: string,
  recordKey: string,
): Promise<void> {
  const schemaName = getProjectSchemaName(projectId);
  const tableName = safeIdent(collection);
  const pool = getPool();
  const exists = await pool.query(
    `SELECT 1 FROM information_schema.tables WHERE table_schema = $1 AND table_name = $2`,
    [schemaName, tableName],
  );
  if (exists.rowCount && exists.rowCount > 0) {
    await pool.query(
      `DELETE FROM "${schemaName}"."${tableName}" WHERE "_record_key" = $1`,
      [recordKey],
    );
  }
}

export async function inspectProjectDb(projectId: string, tableFilter?: string) {
  const schemaName = getProjectSchemaName(projectId);
  const dbPath = getProjectDbPath(projectId);
  const pool = getPool();

  const schemaCheck = await pool.query(
    `SELECT 1 FROM information_schema.schemata WHERE schema_name = $1`,
    [schemaName],
  );
  if (!schemaCheck.rowCount) {
    return {
      exists: false,
      dbPath,
      tables: [] as Array<{ name: string; columns: Array<{ name: string; type: string }>; rowCount: number }>,
      rows: [] as unknown[],
    };
  }

  const tblRes = await pool.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = $1 AND table_type = 'BASE TABLE' AND table_name != '_cerulea_meta'
     ORDER BY table_name`,
    [schemaName],
  );
  const tableNames = tblRes.rows.map((r) => r.table_name);

  const tables: Array<{ name: string; columns: Array<{ name: string; type: string }>; rowCount: number }> = [];
  for (const name of tableNames) {
    const colRes = await pool.query<{ column_name: string; data_type: string }>(
      `SELECT column_name, data_type FROM information_schema.columns
       WHERE table_schema = $1 AND table_name = $2 ORDER BY ordinal_position`,
      [schemaName, name],
    );
    const cntRes = await pool.query<{ c: string }>(
      `SELECT COUNT(*)::text AS c FROM "${schemaName}"."${name}"`,
    );
    tables.push({
      name,
      columns: colRes.rows.map((c) => ({ name: c.column_name, type: c.data_type })),
      rowCount: Number(cntRes.rows[0]?.c ?? 0),
    });
  }

  let rows: unknown[] = [];
  if (tableFilter && tableNames.includes(tableFilter)) {
    const rowRes = await pool.query(
      `SELECT * FROM "${schemaName}"."${tableFilter}" ORDER BY "_updated_at" DESC LIMIT 100`,
    );
    rows = rowRes.rows;
  }

  return { exists: true, dbPath, tables, rows };
}
