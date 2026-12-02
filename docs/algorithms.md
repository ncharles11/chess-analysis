# Analysis algorithms

This document describes the analysis pipeline exactly as it is implemented in `src/domain/` and
`src/application/use-cases/analyzeGame.ts`. It is the developer reference; the product rules live in
[`requirements.md`](../requirements.md) §2–§3 and the interpretation decisions (`D1`–`D16`) and open points
(`O1`–`O7`) live in [`architecture.md`](../architecture.md) §12. Where the code makes an interpretation, the
decision ID is given next to it.

Every constant below is a field of `DEFAULT_ANALYSIS_CONFIG` (`src/domain/config/analysisConfig.ts`) unless
stated otherwise. See [§7 Configuration](#7-configuration-reference) for the full table.

## Contents

1. [Pipeline at a glance](#1-pipeline-at-a-glance)
2. [Engine output and score normalization](#2-engine-output-and-score-normalization)
3. [Win% conversion and ΔWin%](#3-win-conversion-and-δwin)
4. [Classification pipeline](#4-classification-pipeline)
5. [Sacrifice detection and SEE](#5-sacrifice-detection-and-see)
6. [Accuracy](#6-accuracy)
7. [Configuration reference](#7-configuration-reference)
8. [Known gaps and ambiguities](#8-known-gaps-and-ambiguities)

---

## 1. Pipeline at a glance

```mermaid
flowchart TD
    PGN[PGN text] --> Parse[ChessJsPgnParser → GameRecord]
    Parse --> Pos["gamePositions: N + 1 FENs"]
    Pos --> Search["Engine: one search per non-terminal FEN<br/>(MultiPV 2, fixed depth)"]
    Search --> Evals["PositionEvaluation[N+1]"]
    Book["StaticOpeningBook<br/>isBookPosition(fenAfter)"] --> Flags["bookFlags[N]"]
    Evals --> Inputs["buildClassificationInputs<br/>(§3.1 inputs per ply)"]
    Flags --> Inputs
    Inputs --> Classify["classifyMove per ply<br/>(ordered rule pipeline)"]
    Evals --> Curve["whiteWinCurve[N+1]"]
    Classify --> Acc["moveAccuracy per ply"]
    Curve --> Agg["gameAccuracy<br/>(volatility weights + mean)"]
    Acc --> Agg
    Classify --> Summary["Counts per colour and category"]
    Agg --> Result[GameAnalysis]
    Summary --> Result
```

For a game with `N` plies the engine is searched `N + 1` times: once for the start position and once after
every ply. Positions that are checkmate or stalemate are never searched. The same search result serves as
`eval_1` for the ply that starts there and as `eval_after` for the ply that ends there (decision D2).

## 2. Engine output and score normalization

### 2.1 Raw score

The engine reports every score from the point of view of the **side to move** in the analysed position
(`EngineScore`, `src/domain/evaluation/types.ts`):

| Raw UCI score | Meaning |
| --- | --- |
| `{ kind: 'cp', value }` | Centipawns for the side to move. |
| `{ kind: 'mate', moves: n }`, `n > 0` | Side to move mates in `n`. |
| `{ kind: 'mate', moves: n }`, `n < 0` | Side to move is mated in `|n|`. |
| `{ kind: 'mate', moves: 0 }` | Side to move is checkmated (terminal position, decision D1). |

### 2.2 Normalization to one player

`normalizeScore(score, perspective)` (`src/domain/evaluation/winProbability.ts`) converts a raw score into the
perspective of **one player** (`NormalizedEval`):

- `'player-to-move'`: the score was computed in a position where the player is to move (`eval_1`, `eval_2`).
  The sign is kept.
- `'opponent-to-move'`: the score was computed after the player's move (`eval_after`). The sign is inverted.

For centipawn scores the result is `cp = ±value`. For mates the centipawn value is a finite stand-in:

| Case | `cp` | `winPercent` | `mateFor` | `mateAgainst` |
| --- | --- | --- | --- | --- |
| Player mates in `n` | `10000 − 10·n` | `100` | `n` | `null` |
| Player is mated in `n` | `−(10000 − 10·n)` | `0` | `null` | `n` |

`MATE_CP_BASE = 10000` and `MATE_CP_STEP = 10`. Mate-in-0 for the player means the opponent was just
checkmated by the move (`mateFor = 0`). The `mateFor` / `mateAgainst` fields drive the mate rules in §4.

### 2.3 Best score of a position

`bestScoreOf(evaluation)` returns the score used for a position as a whole:

- checkmate (terminal) → `mate 0` (side to move is mated);
- other terminal states → `cp 0`;
- otherwise → the score of `lines[0]` (MultiPV rank 1).

It throws a `RangeError` when a non-terminal evaluation has no lines.

## 3. Win% conversion and ΔWin%

### 3.1 Win%

The logistic model used by lichess (`WIN_PERCENT_COEFFICIENT = 0.00368208`, `src/domain/evaluation/winProbability.ts`):

$$
\text{Win\%}(cp) = 50 + 50 \cdot \left(\frac{2}{1 + e^{-0.00368208\,cp}} - 1\right) = \frac{100}{1 + e^{-0.00368208\,cp}}
$$

- `cpToWinPercent(0) = 50`, and `Win%(cp) + Win%(−cp) = 100` (symmetry, tested).
- The curve is flatter when already winning: the same centipawn loss costs less Win% at +500 than at 0.
- Mate scores bypass the formula and map to exactly `100` or `0` (table in §2.2).

### 3.2 White-POV Win% of a position

`whiteWinPercent(evaluation, sideToMove)` takes `bestScoreOf` the position, normalizes it for the player to move,
and returns `Win%` for White if White is to move, or `100 − Win%` if Black is to move. This is the value
stored per position in `whiteWinCurve` and drives the eval bar, the (Phase 2) eval graph and volatility (§6.2).

### 3.3 ΔWin%

```text
winBefore = Win%(eval_1)          player POV, position before the move
winAfter  = Win%(eval_after)      player POV, position after the move (opponent to move)
ΔWin%     = max(0, winBefore − winAfter)
```

`eval_after` is the **best** score of the next position, negated (decision D2). It is not the score of the move the
player actually played, which is why the engine's best move can still show a small ΔWin% (search noise,
open point O4). `ΔWin%` is never negative.

## 4. Classification pipeline

### 4.1 Inputs

`buildClassificationInputs` (`src/domain/analysis/buildClassificationInputs.ts`) builds one `ClassificationInput`
per ply `i` (position `i` → position `i + 1`):

| Field | Source |
| --- | --- |
| `best1` | `positions[i].lines[0]`, normalized `player-to-move` |
| `best2` | `positions[i].lines[1]`, normalized `player-to-move`; `null` when only one legal move exists |
| `evalAfter` | `bestScoreOf(positions[i + 1])`, normalized `opponent-to-move` |
| `isBookMove` | `openingBook.isBookPosition(fenAfter)` |
| `allPreviousInBook` | every earlier ply of the game was a book move (decision D11) |
| `legalMovesCount` | legal moves in `fenBefore` |

Derived `ClassificationMetrics` (`src/domain/classification/metrics.ts`): `winBefore`, `winAfter`,
`winSecond` (`null` if no `best2`), `deltaWin`, `isBestMove` (played move equals `best1`, case-insensitive),
`secondMoveGap = winBefore − winSecond`.

### 4.2 Rule order

`CLASSIFICATION_PIPELINE` (`src/domain/classification/pipeline.ts`) runs the rules in this order. The first rule that
returns a result wins; the last rule is total and always decides. `pipeline.test.ts` pins the order.

```mermaid
flowchart TD
    Start([ply input + metrics]) --> T{"1. theoryRule<br/>isBookMove AND allPreviousInBook?"}
    T -- yes --> Th["theory (book-move)"]
    T -- no --> M{"2. mateEdgeCaseRule"}
    M -- "best1 mate and eval_after mate" --> MK{"isBestMove OR<br/>mateAfter ≤ mateBefore − 1?"}
    MK -- yes --> Best1["best (mate-kept-optimal)"]
    MK -- no --> Exc1["excellent (mate-kept-slower)"]
    M -- "best1 mate, eval_after not mate" --> MM{"winAfter < 60?"}
    MM -- yes --> Blu1["blunder (missed-mate)"]
    MM -- "no, eval_after ≥ +500 cp" --> Inc1["inaccuracy (missed-mate-capped)"]
    MM -- "otherwise" --> Mis1["mistake (missed-mate-capped)"]
    M -- "eval_after mate against player,<br/>best1 not, winBefore > 20" --> Blu2["blunder (allowed-mate)"]
    M -- no match --> B{"3. brilliantRule<br/>(isBest OR Δ ≤ 2) AND winBefore < 85<br/>AND winAfter ≥ 40 AND legalMoves > 1<br/>AND detectSacrifice?"}
    B -- yes --> Bril["brilliant (sacrifice)"]
    B -- no --> C{"4. criticalRule<br/>(isBest OR Δ ≤ 1) AND gap ≥ 15<br/>AND legalMoves > 1 AND<br/>(winBefore in [15, 85] OR saves forced mate)"}
    C -- yes --> Crit["critical (only-move)"]
    C -- no --> Be{"5. bestRule<br/>isBestMove → engine-best<br/>Δ ≤ 1e-9 → zero-loss"}
    Be -- yes --> Best2["best"]
    Be -- no --> Th2{"6. thresholdRule (total)<br/>ΔWin% against 2 / 5 / 10 / 20"}
    Th2 --> Cls["excellent / okay / inaccuracy / mistake / blunder<br/>(win-loss-threshold)"]
```

### 4.3 Step 1: Theory

`theoryRule`: `isBookMove && allPreviousInBook` → `theory` (`book-move`). Otherwise the rule falls through.
Once a player leaves book, no later ply of that game can be Theory (decision D11), even if the position is
transposed back into the book later. Theory is determined per position (EPD: placement, side, castling and
en-passant fields), so move order does not matter, but a single out-of-book ply ends theory for both colours.

### 4.4 Step 2: forced mate and edge cases

`mateEdgeCaseRule` evaluates three sub-checks in this order. The first one that matches decides.

1. **Mate kept** (`best1.mateFor !== null` and `evalAfter.mateFor !== null`):
   - `best` (`mate-kept-optimal`) when the move is `best_move_1`, or when the mate after the move is at least one
     move shorter than before (`mateAfter ≤ mateBefore − 1`, decision D3);
   - otherwise `excellent` (`mate-kept-slower`).
2. **Missed mate** (`best1.mateFor !== null` and `evalAfter.mateFor === null`). Decision D4 resolves a
   contradiction in the spec, because `Win% < 60` already implies less than about +104 cp, so the spec's
   `+500 cp` cap could never apply:
   - `winAfter < 60` → `blunder` (`missed-mate`);
   - `evalAfter.cp ≥ 500` → `inaccuracy` (`missed-mate-capped`);
   - otherwise → `mistake` (`missed-mate-capped`).
3. **Allowed mate** (`evalAfter.mateAgainst !== null`, `best1.mateAgainst === null`, and `winBefore > 20`) →
   `blunder` (`allowed-mate`). From an already lost position (`winBefore ≤ 20`) allowing a mate is not penalised
   separately and the threshold rule decides (decision D5).

Decided positions (decision D6): when both Win% values are above 95 or both are below 5, ΔWin% is below 5 by
construction, and sub-checks 2 and 3 cannot fire. This is pinned by a property test rather than by code.

### 4.5 Step 3: Brilliant

`brilliantRule` requires all four conditions. The cheap ones are checked first, and the sacrifice test
(§5) runs only when they all hold:

- `isBestMove` or `ΔWin% ≤ brilliantMaxLoss` (2);
- `winBefore < brilliantMaxWinBefore` (85) and `winAfter ≥ brilliantMinWinAfter` (40);
- `legalMovesCount > 1`;
- `detectSacrifice(...).isSacrifice`.

Result: `brilliant` (`sacrifice`).

### 4.6 Step 4: Critical

`criticalRule` requires:

- `isBestMove` or `ΔWin% ≤ criticalMaxLoss` (1);
- `secondMoveGap ≥ criticalSecondMoveGap` (15): the player's best move is at least 15 Win% points better than the
  second-best move. This needs `best2`, so single-move positions never qualify;
- `legalMovesCount > 1`, and either
  - `winBefore ∈ [criticalMinWinBefore, criticalMaxWinBefore]` = `[15, 85]`, or
  - the position saves a forced mate: `best2.mateAgainst !== null` and `best1.mateAgainst === null` (decision D7).

Result: `critical` (`only-move`). Because this rule runs before the Best rule, playing the engine's top move in a
position with a single clearly-best option is reported as Critical, not Best.

### 4.7 Step 5: Best

`bestRule`:

- `isBestMove` → `best` (`engine-best`);
- `ΔWin% ≤ zeroLossEpsilon` (`1e-9`, decision D16) → `best` (`zero-loss`), which covers transpositions and equal
  evaluations.

### 4.8 Step 6: thresholds (total rule)

`thresholdRule` always decides. It maps ΔWin% through the strictly increasing ladder
`winLossExcellent = 2`, `winLossOkay = 5`, `winLossInaccuracy = 10`, `winLossMistake = 20` (`classifyByWinLoss`):

| ΔWin% | Classification |
| --- | --- |
| `Δ < 2` | `excellent` |
| `2 ≤ Δ < 5` | `okay` |
| `5 ≤ Δ < 10` | `inaccuracy` |
| `10 ≤ Δ < 20` | `mistake` |
| `Δ ≥ 20` | `blunder` |

A move with `Δ = 0` that is not the engine move is already caught by the Best rule, so `excellent` covers only
small positive losses. The reason is `win-loss-threshold`.

### 4.9 Output

`classifyMove` returns `{ classification, reason, metrics, decidedBy }`, where `decidedBy` is the rule name:
`theory`, `mate-edge-cases`, `brilliant`, `critical`, `best` or `win-loss-threshold`. Reasons are the
`ClassificationReason` values listed in the code and are intended for debug views and the Phase 3 LLM
explanations.

## 5. Sacrifice detection and SEE

Sacrifice detection only runs inside the Brilliant rule, after the cheap checks (§4.5). It answers one question:
after the move, does the mover have a piece that the opponent can win at a real profit, even though the move
itself was good?

`detectSacrifice` (`src/domain/classification/sacrifice.ts`) returns `rejectedBecause` values in this order:

1. **`promotion`**: UCI length 5 or more (any promotion). Checked first and cheaply.
2. **`already-decisive`**: `eval_1 > sacrificeMaxAdvantageCp` (400 cp, from the mover's point of view). For a mover with a forced mate, the centipawn stand-in is about +10000, so this check rejects the move too.
3. **Exposed pieces** (decision D8): `attackedPieces(fenAfter, mover)` lists the mover's pieces attacked by the
   opponent after the move. The king and pawns are excluded. A lone pawn is worth 1, which is below the
   threshold, so it can never qualify. Empty → **`no-exposed-piece`**.
4. **Net material loss** (decision D9):

   ```text
   worstExchange = max over exposed squares of SEE(fenAfter, square, mover)
   materialLoss  = worstExchange − value of the piece captured by the move itself
   ```

   `materialLoss ≤ 0` → **`equal-trade`**. Otherwise `materialLoss < brilliantMinMaterialLoss` (2) →
   **`loss-below-threshold`**.
5. **Tactical justification**: `ΔWin% ≤ brilliantMaxLoss` (2), otherwise **`not-tactically-justified`**.

If every check passes, `isSacrifice = true`.

### 5.1 Static Exchange Evaluation

`staticExchangeEvaluation(fen, square, defender)` (`src/domain/chess/see.ts`) estimates how much material
`defender` (the owner of the piece on `square`) loses if the opponent starts capturing there.

1. If the square is empty or holds an opponent piece, the result is `0`.
2. Repeatedly take the **least valuable attacker** of the capturing side. Record the value of the piece that
   gets captured, then switch sides. The king may capture only when no attacker of the other side remains on the
   square.
3. Backward induction: each side captures only when it gains, so
   `gain_k = max(0, captured_k − gain_{k+1})`, starting from `gain = 0` after the last capture. The result is
   `gain_0`.

Values come from `PIECE_VALUES`: pawn 1, knight 3, bishop 3, rook 5, queen 9, king 0 (the king is never counted as
material). Pins and checks are ignored, which is standard for SEE. X-ray attackers are counted naturally because
each capturing piece is removed from its origin before the next lookup.

### 5.2 Worked examples (Opera Game, `tests/fixtures/games/opera-game.pgn`)

| Move | Result | Why |
| --- | --- | --- |
| 10. Nxb5 | Not a sacrifice (`loss-below-threshold`, loss 1) | `b5` is defended by `Bc4` and `Qb3`. The exchange is `cxb5 Bxb5`, so SEE = 3 − 1 = 2. Subtracting the pawn captured by the move gives 2 − 1 = 1, which is below 2. This corrects the example in D9, which forgot the bishop's recapture. |
| 13. Rxd7 | Sacrifice (`isSacrifice`), net loss 2, exposed square `d7` | After `Rxd7` the rook on `d7` can be won with SEE = 5. The knight it captured is worth 3, so the net loss is 5 − 3 = 2, which meets `brilliantMinMaterialLoss`. The pipeline test marks it Brilliant when the second-best move is far worse. |
| 16. Qb8+ | `best` (`mate-kept-optimal`), not Brilliant | White already has a forced mate, so step 2 decides first (decision D15, open point O1). |

## 6. Accuracy

### 6.1 Per-move accuracy

`moveAccuracy(ΔWin%)` (`src/domain/accuracy/moveAccuracy.ts`), the lichess model:

$$
\text{Accuracy}_{move} = \operatorname{clamp}\left(103.1668\, e^{-0.04354\,\Delta\text{Win\%}} - 3.1669,\ 0,\ 100\right)
$$

A move with `ΔWin% = 0` scores `99.9999`, not exactly `100`. The final rounding to one decimal absorbs this.
The per-move value is exposed as `PlyAnalysis.accuracy`, always a number, together with
`PlyAnalysis.countsTowardAccuracy`. Both come from `plyAccuracy(ply, settings)`, the same function the aggregate
uses, so the displayed value and the aggregated value can never diverge (see §6.5).

### 6.2 Volatility weights

`volatilityWeights(whiteWinCurve, settings)` (`src/domain/accuracy/gameAccuracy.ts`) gives every ply a weight
that reflects how sharp the position was around it.

1. The curve has `N + 1` White-POV Win% points, one per position.
2. Window size `w` (in points):
   - `'auto'`: `clamp(floor(N / 10), 2, 8)` (decision D12, lichess default);
   - explicit integer: `min(setting, max(N, 1))`;
   - finally `w = clamp(w, 2, N + 1)`.
3. The first `w − 2` plies reuse the opening window (the first `w` points). Each later ply uses the sliding window of
   `w` points that ends at the position after it. This yields exactly `N` windows.
4. Each window's weight is its **population** standard deviation, clamped to
   `[minVolatilityWeight, maxVolatilityWeight] = [0.5, 12]`.

A flat curve gives every ply the minimum weight. A sharp swing raises the weight of the plies around it, so an
error in a sharp position costs more.

### 6.3 Per-colour aggregation

`gameAccuracy` computes each colour separately (decision D13):

```text
scores_c   = [ score(ply) for plies of colour c ]        (excluded plies are skipped)
weights_c  = [ volatilityWeight(ply) for the same plies ]
accuracy_c = round( ( weightedMean(scores_c, weights_c) + harmonicMean(scores_c) ) / 2, decimals )
```

- `score(ply)` is `moveAccuracy(ΔWin%)` for every non-Theory ply. For Theory plies it is `100` when
  `theoryMode = 'score-100'` (default, open point O2), and the ply is skipped when `theoryMode = 'exclude'`.
- `harmonicMean` floors each value at `1e-3`, so one zero score cannot collapse the whole game to zero.
- `decimals = 1`.
- A colour with no scored plies gets `100`.

The result is `GameAccuracy { w, b }`. `GameAnalysis.summary[colour].accuracy` repeats the same value.

### 6.4 Plausibility

The unit tests assert that an all-best game gives `100.0` for both colours, that a typical 1500-level game lands
between 55 and 85, and that one blunder costs more in a sharp position than the same ΔWin% in a quiet one. The
integration test on the Opera Game asserts that Morphy (White) is at least 80 and clearly ahead of Black.

### 6.5 Theory accuracy per ply

`plyAccuracy(ply, settings)` in `domain/accuracy/gameAccuracy.ts` is the single source of truth:

| Ply | `theoryMode = 'score-100'` (default) | `theoryMode = 'exclude'` |
| --- | --- | --- |
| Theory | `{ value: 100, counted: true }` | `{ value: moveAccuracy(ΔWin%), counted: false }` |
| Any other | `{ value: moveAccuracy(ΔWin%), counted: true }` | same |

Under `score-100` a Theory ply shows exactly 100 and counts as 100 in the aggregate. Under `exclude` it still shows
its own move accuracy (the move list displays "(not counted)"), but it is left out of the weighted and harmonic means.
Both modes are covered in `gameAccuracy.test.ts` and in the `analyzeGame` integration test. (Phase 1 displayed
`moveAccuracy(ΔWin%)` for Theory plies while the aggregate counted 100; that inconsistency is resolved.)

## 7. Configuration reference

All tunables live in `AnalysisConfig` (`src/domain/config/analysisConfig.ts`). `DEFAULT_ANALYSIS_CONFIG` is deeply
frozen. `createAnalysisConfig(overrides)` merges per section and validates the result with `assertValidConfig`,
which throws `InvalidConfigError` on any invariant violation. Rules never import the default config; the config is
passed explicitly.

| Parameter | Default | Role (see section) |
| --- | --- | --- |
| `engine.multiPv` | `2` | Lines per search. Must be an integer ≥ 2 (Critical needs `eval_2`). §4.6 |
| `engine.depth` | `16` | Fixed search depth per position. Env default `VITE_ENGINE_DEPTH`. §1 |
| `engine.moveTimeMs` | `null` | Optional per-position time cap. `null` means depth only. |
| `classification.winLossExcellent` | `2` | ΔWin% below this is Excellent. §4.8 |
| `classification.winLossOkay` | `5` | ΔWin% below this is Okay. §4.8 |
| `classification.winLossInaccuracy` | `10` | ΔWin% below this is Inaccuracy. §4.8 |
| `classification.winLossMistake` | `20` | ΔWin% below this is Mistake; otherwise Blunder. §4.8 |
| `classification.criticalSecondMoveGap` | `15` | Minimum Win% gap between the best and second-best move. §4.6 |
| `classification.criticalMaxLoss` | `1` | Maximum ΔWin% for a Critical move that is not the engine move. §4.6 |
| `classification.criticalMinWinBefore` | `15` | Lower bound of the Critical Win% band. §4.6 |
| `classification.criticalMaxWinBefore` | `85` | Upper bound of the Critical Win% band. §4.6 |
| `classification.brilliantMaxWinBefore` | `85` | No Brilliant when already this winning. §4.5 |
| `classification.brilliantMinWinAfter` | `40` | Sacrifice must leave at least this Win%. §4.5 |
| `classification.brilliantMaxLoss` | `2` | Maximum ΔWin% for a Brilliant move. §4.5 |
| `classification.brilliantMinMaterialLoss` | `2` | Minimum net material loss (SEE) to count as a sacrifice. §5 |
| `classification.sacrificeMaxAdvantageCp` | `400` | No sacrifice when already this far ahead (cp). §5 |
| `classification.missedMateBlunderBelow` | `60` | Missed mate is a Blunder when Win% after is below this. §4.4 |
| `classification.missedMateStillWinningCp` | `500` | Missed mate is capped at Inaccuracy when still this far ahead. §4.4 |
| `classification.allowedMateMinWinBefore` | `20` | Allowing a mate is penalised only above this Win%. §4.4 |
| `classification.decidedPositionWinPercent` | `95` | Decided-position band. No rule reads it; the D6 property test in `pipeline.test.ts` uses it. §4.4 |
| `classification.zeroLossEpsilon` | `1e-9` | Float tolerance for "ΔWin% equals zero". §4.7 |
| `accuracy.theoryMode` | `'score-100'` | Theory plies scored 100 or excluded. §6.3 |
| `accuracy.volatilityWindow` | `'auto'` | Window in plies or `'auto'`. §6.2 |
| `accuracy.minVolatilityWeight` | `0.5` | Lower clamp of the volatility weight. §6.2 |
| `accuracy.maxVolatilityWeight` | `12` | Upper clamp of the volatility weight. §6.2 |
| `accuracy.decimals` | `1` | Decimals of the final accuracy. §6.3 |

The validation rules enforced by `assertValidConfig` are: the ΔWin% ladder must be strictly increasing within
`(0, 100]`; the percentage fields must lie in `[0, 100]`; `criticalMinWinBefore ≤ criticalMaxWinBefore`;
`decidedPositionWinPercent > 50`; `brilliantMinMaterialLoss > 0`; `volatilityWindow` is `'auto'` or an integer ≥ 2;
and `0 < minVolatilityWeight ≤ maxVolatilityWeight`.

## 8. Known gaps and ambiguities

| Item | Status |
| --- | --- |
| Theory accuracy (§6.5) | Resolved: per-ply and aggregate share `plyAccuracy()`. The default mode stays `score-100` (O2). |
| Mating sacrifices cannot be Brilliant (D15) | Literal spec reading. Changing it means a sacrifice check inside step 2 (O1). |
| Search noise on the engine's best move (O4) | ΔWin% can be above zero when the played move is `best_move_1`, because position `i + 1` is searched separately. The move stays Best, but accuracy drops slightly. |
| Horizon effect on the engine's best move (O8) | At a modest depth, the search of position `i` may miss a mate that the search of `i + 1` finds, so the "allowed mate" rule rates the engine's own move a Blunder (observed on the Opera Game, 15…Nxd7, at depth 10). Retry mode skips such plies (D21); the classifier itself follows the spec literally. |
| Retry judgement (Phase 3, D20) | A retried move is classified with this same pipeline: `best1` / `best2` and `legalMovesCount` from the original analysis, `eval_after` from one fresh search of the attempted position (D2 method), Theory disabled. Accepted: Brilliant, Critical, Best, Excellent. |
| Depth and time calibration (O6) | Default depth 16 is not calibrated against measured durations. |
| Insufficient-material and 50-move positions | They are searched like any other position, because a PGN may continue past them. The engine scores them about 0.00. |
| `PositionEvaluation.depth` for terminal positions | Reported as `0`; no search runs. |

[↑ Back to top](#analysis-algorithms)
