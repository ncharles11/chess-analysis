# Opening data provenance

`a.tsv` to `e.tsv` are copied unmodified from
[lichess-org/chess-openings](https://github.com/lichess-org/chess-openings), commit
`48a8c0e733facfdc9a3723fe882e51ec28014074` (downloaded 2026-12-02). 3,865 named lines (ECO A00 to E99).

**License:** CC0-1.0 (public domain dedication), as stated in the repository README and its GitHub license
metadata. No attribution is required; this note is kept for traceability.

Rebuild the book after updating the files:

```bash
npm run book:build   # → src/infrastructure/opening/data/book.json (7,982 positions)
```

The Phase 1 seed (`seed.tsv`, 26 lines) was removed: every one of its lines is covered by the full dataset.
