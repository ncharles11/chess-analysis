import type { FastifyInstance } from 'fastify';
import type { AuthService } from '../../application/AuthService.ts';
import type { GameHistoryService } from '../../application/GameHistoryService.ts';
import { currentUser, requireUser, type SessionCookieSettings } from '../plugins/session.ts';
import { GameIdParams, ListGamesQuery, SaveGameBody } from '../schemas.ts';
import { savedGameJson, summaryJson } from '../serializers.ts';

export interface GameRoutesOptions {
  readonly auth: AuthService;
  readonly history: GameHistoryService;
  readonly cookie: SessionCookieSettings;
}

/**
 * A full analysis (N+1 positions with their PVs, N classified plies) is a few hundred KB
 * for a long game; 8 MiB leaves ample room while bounding memory per request.
 */
export const SAVE_BODY_LIMIT_BYTES = 8 * 1024 * 1024;

const HTTP_CREATED = 201;
const HTTP_NO_CONTENT = 204;

export function gameRoutes(app: FastifyInstance, { auth, history, cookie }: GameRoutesOptions) {
  const guarded = { preHandler: requireUser(auth, cookie) };

  app.post(
    '/api/games',
    { ...guarded, bodyLimit: SAVE_BODY_LIMIT_BYTES },
    async (request, reply) => {
      const body = SaveGameBody.parse(request.body);
      const saved = await history.save(currentUser(request).id, {
        schemaVersion: body.schemaVersion,
        pgn: body.pgn,
        metadata: body.metadata,
        game: body.game,
        analysis: body.analysis,
      });
      return reply.status(HTTP_CREATED).send({ game: summaryJson(saved) });
    },
  );

  app.get('/api/games', guarded, async (request) => {
    const query = ListGamesQuery.parse(request.query);
    const page = await history.list(currentUser(request).id, query.limit, query.cursor ?? null);
    return { items: page.items.map(summaryJson), nextCursor: page.nextCursor, total: page.total };
  });

  app.get('/api/games/:id', guarded, async (request) => {
    const { id } = GameIdParams.parse(request.params);
    return { game: savedGameJson(await history.get(currentUser(request).id, id)) };
  });

  app.delete('/api/games/:id', guarded, async (request, reply) => {
    const { id } = GameIdParams.parse(request.params);
    await history.delete(currentUser(request).id, id);
    return reply.status(HTTP_NO_CONTENT).send();
  });
}
