import type { Kysely } from 'kysely';
import type { SessionRepository } from '../../../application/ports.ts';
import type { Session, User } from '../../../domain/types.ts';
import type { Database } from '../schema.ts';

export class PgSessionRepository implements SessionRepository {
  private readonly db: Kysely<Database>;

  constructor(db: Kysely<Database>) {
    this.db = db;
  }

  async create(session: Session): Promise<void> {
    await this.db
      .insertInto('sessions')
      .values({
        token_hash: session.tokenHash,
        user_id: session.userId,
        created_at: session.createdAt,
        expires_at: session.expiresAt,
      })
      .execute();
  }

  async findUser(tokenHash: string, now: Date): Promise<{ user: User; session: Session } | null> {
    const row = await this.db
      .selectFrom('sessions')
      .innerJoin('users', 'users.id', 'sessions.user_id')
      .select([
        'sessions.token_hash',
        'sessions.created_at as session_created_at',
        'sessions.expires_at',
        'users.id',
        'users.email',
        'users.display_name',
        'users.created_at',
      ])
      .where('sessions.token_hash', '=', tokenHash)
      .where('sessions.expires_at', '>', now)
      .executeTakeFirst();
    if (!row) return null;
    return {
      user: {
        id: row.id,
        email: row.email,
        displayName: row.display_name,
        createdAt: row.created_at,
      },
      session: {
        tokenHash: row.token_hash,
        userId: row.id,
        createdAt: row.session_created_at,
        expiresAt: row.expires_at,
      },
    };
  }

  async extend(tokenHash: string, expiresAt: Date): Promise<void> {
    await this.db
      .updateTable('sessions')
      .set({ expires_at: expiresAt })
      .where('token_hash', '=', tokenHash)
      .execute();
  }

  async delete(tokenHash: string): Promise<void> {
    await this.db.deleteFrom('sessions').where('token_hash', '=', tokenHash).execute();
  }

  async deleteExpired(now: Date): Promise<number> {
    const result = await this.db
      .deleteFrom('sessions')
      .where('expires_at', '<=', now)
      .executeTakeFirst();
    return Number(result.numDeletedRows);
  }
}
