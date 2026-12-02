import { sql, type Kysely } from 'kysely';

/**
 * Accounts, sessions and analysed-game history. `gen_random_uuid()` is built into
 * PostgreSQL 13+, so no extension is needed.
 */
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('users')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    // Stored normalised (trimmed, lower-case) by the auth service.
    .addColumn('email', 'text', (col) => col.notNull().unique())
    .addColumn('display_name', 'text')
    .addColumn('password_hash', 'text', (col) => col.notNull())
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addCheckConstraint('users_email_normalised', sql`email = lower(btrim(email))`)
    .execute();

  await db.schema
    .createTable('sessions')
    // SHA-256 (hex) of the cookie token; the token itself is never stored.
    .addColumn('token_hash', 'char(64)', (col) => col.primaryKey())
    .addColumn('user_id', 'uuid', (col) => col.notNull().references('users.id').onDelete('cascade'))
    .addColumn('created_at', 'timestamptz', (col) => col.notNull())
    .addColumn('expires_at', 'timestamptz', (col) => col.notNull())
    .execute();
  await db.schema.createIndex('sessions_user_id_idx').on('sessions').column('user_id').execute();
  await db.schema
    .createIndex('sessions_expires_at_idx')
    .on('sessions')
    .column('expires_at')
    .execute();

  await db.schema
    .createTable('analyzed_games')
    .addColumn('id', 'uuid', (col) => col.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('user_id', 'uuid', (col) => col.notNull().references('users.id').onDelete('cascade'))
    .addColumn('schema_version', 'smallint', (col) => col.notNull())
    .addColumn('pgn', 'text', (col) => col.notNull())
    .addColumn('game', 'jsonb', (col) => col.notNull())
    .addColumn('analysis', 'jsonb', (col) => col.notNull())
    .addColumn('white_name', 'text', (col) => col.notNull())
    .addColumn('black_name', 'text', (col) => col.notNull())
    .addColumn('white_rating', 'integer')
    .addColumn('black_rating', 'integer')
    .addColumn('result', 'text', (col) => col.notNull())
    .addColumn('opening_eco', 'text')
    .addColumn('opening_name', 'text')
    .addColumn('ply_count', 'integer', (col) => col.notNull())
    .addColumn('accuracy_white', sql`numeric(4,1)`, (col) => col.notNull())
    .addColumn('accuracy_black', sql`numeric(4,1)`, (col) => col.notNull())
    .addColumn('source', 'text', (col) => col.notNull())
    .addColumn('depth', 'integer', (col) => col.notNull())
    .addColumn('created_at', 'timestamptz', (col) => col.notNull().defaultTo(sql`now()`))
    .addCheckConstraint('analyzed_games_result', sql`result in ('1-0', '0-1', '1/2-1/2', '*')`)
    .execute();
  // Serves the keyset pagination: WHERE user_id = ? AND (created_at, id) < (?, ?) ORDER BY … DESC.
  await db.schema
    .createIndex('analyzed_games_user_created_idx')
    .on('analyzed_games')
    .columns(['user_id', 'created_at desc', 'id desc'])
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('analyzed_games').execute();
  await db.schema.dropTable('sessions').execute();
  await db.schema.dropTable('users').execute();
}
