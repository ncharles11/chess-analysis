import type { Kysely, Selectable } from 'kysely';
import type { UserRepository } from '../../../application/ports.ts';
import { AppError } from '../../../domain/errors.ts';
import type { User, UserWithCredential } from '../../../domain/types.ts';
import type { Database, UsersTable } from '../schema.ts';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && error.code === UNIQUE_VIOLATION;

const toUser = (
  row: Pick<Selectable<UsersTable>, 'id' | 'email' | 'display_name' | 'created_at'>,
): User => ({
  id: row.id,
  email: row.email,
  displayName: row.display_name,
  createdAt: row.created_at,
});

export class PgUserRepository implements UserRepository {
  private readonly db: Kysely<Database>;

  constructor(db: Kysely<Database>) {
    this.db = db;
  }

  async findByEmail(email: string): Promise<UserWithCredential | null> {
    const row = await this.db
      .selectFrom('users')
      .select(['id', 'email', 'display_name', 'created_at', 'password_hash'])
      .where('email', '=', email)
      .executeTakeFirst();
    return row ? { ...toUser(row), passwordHash: row.password_hash } : null;
  }

  async create(input: {
    email: string;
    passwordHash: string;
    displayName: string | null;
  }): Promise<User> {
    try {
      const row = await this.db
        .insertInto('users')
        .values({
          email: input.email,
          password_hash: input.passwordHash,
          display_name: input.displayName,
        })
        .returning(['id', 'email', 'display_name', 'created_at'])
        .executeTakeFirstOrThrow();
      return toUser(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('email-taken', 'An account with this e-mail already exists');
      }
      throw error;
    }
  }
}
