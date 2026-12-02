import type { OpeningBook, OpeningInfo } from '@/application';
import { toEpd, type Epd, type Fen } from '@/domain';

/**
 * Shape of book.json, produced by scripts/build-opening-book.mjs.
 * Every position along a known line is a key; only named positions carry info.
 */
export type OpeningBookData = Readonly<Record<Epd, OpeningInfo | null>>;

/** In-memory EPD → opening lookup. Phase 1 ships a seed; Phase 2 the full lichess dataset. */
export class StaticOpeningBook implements OpeningBook {
  private readonly entries: ReadonlyMap<Epd, OpeningInfo | null>;

  constructor(data: OpeningBookData) {
    this.entries = new Map(Object.entries(data));
  }

  isBookPosition(fen: Fen): boolean {
    return this.entries.has(toEpd(fen));
  }

  lookup(fen: Fen): OpeningInfo | null {
    return this.entries.get(toEpd(fen)) ?? null;
  }
}

/** Lazily imports the JSON so the book does not bloat the initial bundle. */
export async function loadStaticOpeningBook(): Promise<StaticOpeningBook> {
  const { default: data } = (await import('./data/book.json')) as { default: OpeningBookData };
  return new StaticOpeningBook(data);
}
