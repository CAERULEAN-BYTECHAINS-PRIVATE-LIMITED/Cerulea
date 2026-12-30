import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

/**
 * Per-project isolated SQLite database (`OPS-002`).
 * Each deployed project gets its own file at `<dataDir>/projects/<projectId>.db`
 * containing one real SQL table per Blueprint collection with its declared attributes
 * so it can be opened directly in Drizzle Studio or any SQLite viewer.
 */

export interface CollectionFieldDef {
  name: string;
  type?: string;
}

export interface CollectionDef {
  name: string;
  fields?: CollectionFieldDef[];
}

function projectsDbDir(): string {
  const mainDbPath = process.env.DB_PATH ?? path.join(process.cwd(), 'data', 'cerulea.db');
  return path.join(path.dirname(mainDbPath), 'projects');
}

export function safeIdent(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/^_+/, '');
  if (!cleaned) return 'col_item';
  return /^[0-9]/.test(cleaned) ? `t_${cleaned}` : cleaned;
}

function safeProjectFileId(projectId: string): string {
  return String(projectId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function getProjectDbPath(projectId: string): string {
  return path.join(projectsDbDir(), `${safeProjectFileId(projectId)}.db`);
}

function sqlTypeForField(rawType: unknown): string {
  const t = typeof rawType === 'string'
    ? rawType.toLowerCase()
    : rawType && typeof rawType === 'object'
      ? Object.keys(rawType as Record<string, unknown>)[0]?.toLowerCase() ?? 'text'
      : 'text';
  if (/^(int|integer|bigint|u8|u16|u32|u64|u128|i32|i64|bool|boolean)$/.test(t)) return 'INTEGER';
  if (/^(float|double|decimal|number|real)$/.test(t)) return 'REAL';
  return 'TEXT';
}

function toSqlValue(value: unknown): string | number | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

function openProjectDb(projectId: string): Database.Database {
  const dbPath = getProjectDbPath(projectId);
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('synchronous = NORMAL');
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS _cerulea_meta (
      collection  TEXT PRIMARY KEY,
      table_name  TEXT NOT NULL,
      fields_json TEXT NOT NULL DEFAULT '[]',
      updated_at  INTEGER NOT NULL
    );
  `);
  return sqlite;
}

function ensureTableAndColumns(
  sqlite: Database.Database,
  collectionName: string,
  fields: CollectionFieldDef[],
): string {
  const tableName = safeIdent(collectionName);
  const colDefs: string[] = [
    '_record_key TEXT PRIMARY KEY',
    '_actor TEXT NOT NULL DEFAULT \'system\'',
    '_updated_at INTEGER NOT NULL',
  ];
  const seen = new Set<string>(['_record_key', '_actor', '_updated_at']);

  for (const f of fields) {
    const col = safeIdent(f.name);
    if (seen.has(col.toLowerCase())) continue;
    seen.add(col.toLowerCase());
    colDefs.push(`"${col}" ${sqlTypeForField(f.type)}`);
  }

  sqlite.exec(`CREATE TABLE IF NOT EXISTS "${tableName}" (${colDefs.join(', ')});`);

  // Add any newly declared or newly written columns safely
  const existingCols = new Set(
    (sqlite.prepare(`PRAGMA table_info("${tableName}")`).all() as Array<{ name: string }>).map((c) =>
      c.name.toLowerCase(),
    ),
  );
  for (const f of fields) {
    const col = safeIdent(f.name);
    if (!existingCols.has(col.toLowerCase())) {
      sqlite.exec(`ALTER TABLE "${tableName}" ADD COLUMN "${col}" ${sqlTypeForField(f.type)};`);
      existingCols.add(col.toLowerCase());
    }
  }

  sqlite
    .prepare(
      `INSERT INTO _cerulea_meta (collection, table_name, fields_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(collection) DO UPDATE SET
         table_name = excluded.table_name,
         fields_json = excluded.fields_json,
         updated_at = excluded.updated_at`,
    )
    .run(collectionName, tableName, JSON.stringify(fields.map((f) => f.name)), Date.now());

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

/** Creates `<projectId>.db` and real SQL tables for every Blueprint/schema collection. */
export function provisionProjectDb(
  projectId: string,
  collections: CollectionDef[],
): { dbPath: string; tables: string[] } {
  const sqlite = openProjectDb(projectId);
  const tables: string[] = [];
  try {
    const tx = sqlite.transaction(() => {
      for (const col of collections) {
        tables.push(ensureTableAndColumns(sqlite, col.name, col.fields ?? []));
      }
    });
    tx();
  } finally {
    sqlite.close();
  }
  return { dbPath: getProjectDbPath(projectId), tables };
}

/** Inserts or updates a live record into `<projectId>.db`'s collection table. */
export function upsertProjectDbRecord(
  projectId: string,
  collection: string,
  recordKey: string,
  data: Record<string, unknown>,
  actor: string,
): void {
  const sqlite = openProjectDb(projectId);
  try {
    const fields: CollectionFieldDef[] = Object.keys(data).map((k) => ({ name: k, type: 'String' }));
    const tableName = ensureTableAndColumns(sqlite, collection, fields);

    const cols = ['_record_key', '_actor', '_updated_at'];
    const vals: Array<string | number | null> = [recordKey, actor, Date.now()];
    const updates = ['_actor = excluded._actor', '_updated_at = excluded._updated_at'];

    const used = new Set<string>(['_record_key', '_actor', '_updated_at']);
    for (const [k, v] of Object.entries(data)) {
      const col = safeIdent(k);
      if (used.has(col.toLowerCase())) continue;
      used.add(col.toLowerCase());
      cols.push(`"${col}"`);
      vals.push(toSqlValue(v));
      updates.push(`"${col}" = excluded."${col}"`);
    }

    const placeholders = cols.map(() => '?').join(', ');
    sqlite
      .prepare(
        `INSERT INTO "${tableName}" (${cols.join(', ')}) VALUES (${placeholders})
         ON CONFLICT(_record_key) DO UPDATE SET ${updates.join(', ')}`,
      )
      .run(...vals);
  } finally {
    sqlite.close();
  }
}

export function deleteProjectDbRecord(projectId: string, collection: string, recordKey: string): void {
  const dbPath = getProjectDbPath(projectId);
  if (!fs.existsSync(dbPath)) return;
  const sqlite = openProjectDb(projectId);
  try {
    const tableName = safeIdent(collection);
    const exists = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name = ?")
      .get(tableName);
    if (exists) {
      sqlite.prepare(`DELETE FROM "${tableName}" WHERE _record_key = ?`).run(recordKey);
    }
  } finally {
    sqlite.close();
  }
}

export function inspectProjectDb(projectId: string, tableFilter?: string) {
  const dbPath = getProjectDbPath(projectId);
  if (!fs.existsSync(dbPath)) {
    return { exists: false, dbPath, tables: [] as Array<{ name: string; columns: Array<{ name: string; type: string }>; rowCount: number }>, rows: [] as unknown[] };
  }
  const sqlite = new Database(dbPath, { readonly: true });
  try {
    const tableNames = (
      sqlite
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != '_cerulea_meta' ORDER BY name")
        .all() as Array<{ name: string }>
    ).map((r) => r.name);

    const tables = tableNames.map((name) => {
      const columns = (
        sqlite.prepare(`PRAGMA table_info("${name}")`).all() as Array<{ name: string; type: string }>
      ).map((c) => ({ name: c.name, type: c.type }));
      const rowCount = (sqlite.prepare(`SELECT COUNT(*) AS c FROM "${name}"`).get() as { c: number }).c;
      return { name, columns, rowCount };
    });

    let rows: unknown[] = [];
    if (tableFilter && tableNames.includes(tableFilter)) {
      rows = sqlite.prepare(`SELECT * FROM "${tableFilter}" ORDER BY _updated_at DESC LIMIT 100`).all();
    }

    return { exists: true, dbPath, tables, rows };
  } finally {
    sqlite.close();
  }
}
