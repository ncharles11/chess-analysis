# **Functional Specifications — Chess Game Analyzer Application**

# **1\. Context and Objectives**

The objective is to design a web (and/or mobile) application allowing chess players to import their games, obtain an overall accuracy score for each player, and view a detailed move-by-move classification based on a chess engine evaluation (such as Stockfish).  
The application aims to provide a smooth, fast, and visually clear alternative to existing tools (Chess.com Game Review, Lichess Analysis, WintrChess), with clear feedback on mistakes, brilliant moves, and opening theory.

# **2\. Functional Scope**

## **2.1 Game Import**

* **PGN Import**: Direct copy-paste of a PGN string or upload of a `.pgn` file.  
* **External API Import**: Automatic retrieval of recent games using a Chess.com or Lichess username (via public APIs).  
* **Manual Entry**: Ability to play moves directly on an empty board or starting from a custom FEN position.

## **2.2 Move Classification**

Each move played by White and Black is evaluated against the engine's top choice and classified into one of the following 9 categories:

| Category | Symbol / Icon | Color (Hex Code) | Attribution Criteria (Business Logic) |
| :---- | :---- | :---- | :---- |
| **Brilliant** | \!\! | `#1BACA6` | Material sacrifice (or non-obvious move) that maintains or significantly improves the position, without already being completely winning beforehand. |
| **Critical** | \! | `#5C8BB0` | The only move that maintains an advantage or saves the game (significant gap compared to the engine's 2nd best move). |
| **Best** | Star (★) | `#81B64C` | Move matching the engine's 1st choice (accuracy loss ≈ 0%). |
| **Excellent** | Thumbs up (👍) | `#96BC4B` | Move nearly as strong as the best move (Win% loss \< 2%). |
| **Okay** | Checkmark (✓) | `#8CA274` | Playable move that broadly maintains the evaluation (Win% loss between 2% and 5%). |
| **Inaccuracy** | ?\! | `#F0C15C` | Slight imprecision that weakens the position (Win% loss between 5% and 10%). |
| **Mistake** | ? | `#E6912C` | Notable error that loses an advantage or puts the player in difficulty (Win% loss between 10% and 20%). |
| **Blunder** | ?? | `#CA3431` | Major oversight that flips the outcome of the game or hangs material for free (Win% loss \>= 20% or missed forced mate). |
| **Theory** | Open book (📖) | `#A88865` | Move belonging to the opening theory database (until the player leaves book). |

## **2.3 Accuracy Calculation**

Accuracy is calculated by converting engine evaluations (centipawns or forced mate) into a Win Probability (Win%). This ensures that an error in an already winning position (+8 to \+5) is not penalized as harshly as an error in an equal position (0.0 to \-3.0). The full formula and aggregation method are detailed in Section 3.5.

## **2.4 Analysis Interface (Main Screen)**

* **Interactive Chessboard**: Smooth navigation (keyboard arrows, clicking moves, board flip, 2D / 3D View Toggle), display of best-move arrows, and move classification badges directly on the destination square.  
* **Vertical Evaluation Bar**: Real-time updates (White / Black) showing the numerical score (+1.4, M3, etc.).  
* **Comparative Summary Table**: Side-by-side display of both players (username, overall accuracy percentage, and count of all 9 move categories).  
* **Evaluation Graph**: Chronological advantage curve across the entire game, clickable to jump directly to critical moments.  
* **"Retry" Mode (V2)**: Ability to replay one's own Mistakes and Blunders to find the best move.

## **2.5 Cinematic 3D Board & Broadcast Mode**

In addition to the standard 2D analysis board, the application includes an immersive, cinematic 3D visualization mode tailored for players, analysts, and streamers:

* **2D / 3D Seamless Toggle**: Instant switching between the flat 2D tactical board and the 3D cinematic board at any move in the game without losing the current analysis state.  
* **Cinematic 3D Rendering & Lighting**: High-detail 3D chess pieces and beveled dark board with realistic surface reflections, dramatic studio/volumetric spotlighting, depth-of-field ambiance, and subtle board edge coordinates (a–h, 1–8).  
* **Dynamic Move & Capture Animations**: Smooth piece transitions, dramatic capture/impact physics (such as piece knock-downs or king toppling on checkmate/resignation), and visual highlights triggered on key moments (Brilliant, Critical, Blunder, Check).  
* **Interactive Camera Controls**: Preset camera angles (Standard Broadcast, Player Perspective, Top-Down Hybrid, Dramatic Low-Angle) plus smooth orbit/zoom controls and automatic dynamic camera shifts on critical moves or checkmates.  
* **Floating Spatial HUD (Broadcast Overlay)**: Minimalist, dark Liquid Glass HUD panels with subtle backdrop blur and specular borders flanking the 3D board displaying:  
  * Player names, ratings/titles, and match clocks.  
  * Synchronized move list with the active move highlighted.  
  * Real-time evaluation bar and 3D/floating move classification badges (\!\!, \!, ?, ??) anchored above the destination square.  
* **Streamer & Showcase Mode**: Clean, distraction-free fullscreen broadcast layout designed for live streaming, game recaps, and shareable video/clip exports.

# **3\. Move Classification Algorithms and Diagrams**

## **3.1 Required Input Data per Half-Move (Ply)**

To classify each played move (move\_played) transitioning from FEN\_before to FEN\_after, the analysis engine (configured with MultiPV \>= 2\) must provide:

* Position before the move (FEN\_before), position after the move (FEN\_after), and the number of legal moves available in FEN\_before (legal\_moves\_count).  
* Evaluation before the move (MultiPV \>= 2):  
  * Best engine move (best\_move\_1) and its evaluation (eval\_1, in centipawns or Mate in N).  
  * Second-best engine move (best\_move\_2) and its evaluation (eval\_2).  
* Evaluation after the move (eval\_after), normalized from the perspective of the player who just moved.  
* Material state before and after the move (Pawn \= 1, Knight \= 3, Bishop \= 3, Rook \= 5, Queen \= 9\) and detection of hanging/en prise pieces (capture and exchange analysis).

## **3.2 Evaluation Normalization and Win% Conversion**

Before comparison, raw engine scores are normalized into Win Probability (Win%) from the active player's perspective:

* **Forced Mate Scores**:  
  * Forced mate for the active player (M+n): Win% \= 100% (keep flag mate\_for \= n; equivalent cp capped at \+10000 \- 10 × n).  
  * Forced mate against the active player (M-n): Win% \= 0% (keep flag mate\_against \= n; equivalent cp capped at \-10000 \+ 10 × n).  
* **Centipawns (cp) to Win% Conversion**:  
  Win% \= 50 \+ 50 × ((2 / (1 \+ exp(-0.00368208 × cp))) \- 1\)  
* **Win Probability Loss (ΔWin%)**:  
  ΔWin% \= max(0, Win%(eval\_1) \- Win%(eval\_after))

## **3.3 Main Decision Tree (Sequential Classification Pipeline)**

Each move passes through a strictly ordered pipeline. The first matching rule determines the final category to avoid conflicts:

1. **Step 1 — Opening Theory Check (Theory)**:  
   * IF is\_book\_move \== True AND all previous moves in the game were in theory → Assign Theory (📖) and stop.  
   * ELSE → Proceed to Step 2\.  
2. **Step 2 — Forced Mate & Edge-Case Rules**:  
   * IF eval\_1 is a forced mate for the player AND eval\_after remains a forced mate for the player → Assign Best (★) if the mate path is optimal, otherwise Excellent (👍), and stop.  
   * **Missed Mate**: IF eval\_1 was a forced mate for the player (Win%\_before \== 100%) AND eval\_after drops the decisive advantage (Win%\_after \< 60%) → Force Blunder (??) and stop. If the player remains overwhelmingly winning (eval\_after \>= \+500 cp), cap the penalty at Mistake (?) or Inaccuracy (?\!).  
   * **Allowed Mate**: IF eval\_after allows a forced mate for the opponent when the position was not already lost (Win%\_before \> 20%) → Force Blunder (??) and stop.  
   * **Already Decided Positions**: IF Win%\_before \> 95% and Win%\_after \> 95% (or \< 5% both before and after), avoid triggering a Blunder as long as the overall outcome of the game does not change.  
* ELSE → Proceed to Step 3\.  
3. **Step 3 — Brilliant Move Check (Brilliant)**:  
   * Verify all 4 cumulative conditions:  
     * a) Move quality: move\_played \== best\_move\_1 OR ΔWin% \<= 2%.  
     * b) Validated material sacrifice (see Sub-Algorithm 3.4).  
     * c) Non-trivial context: Win%(eval\_1) \< 85% (not already completely winning beforehand) AND Win%(eval\_after) \>= 40% (the move does not leave a lost position).  
     * d) Non-obviousness: legal\_moves\_count \> 1 (excludes forced single legal moves or trivial recaptures).  
   * IF all 4 conditions are met → Assign Brilliant (\!\!) and stop.  
   * ELSE → Proceed to Step 4\.  
4. **Step 4 — Critical Move Check (Critical)**:  
   * Verify all 3 cumulative conditions:  
   * a) Move quality: move\_played \== best\_move\_1 OR ΔWin% \<= 1%.  
     * b) Decisive gap over the 2nd best move: Win%(eval\_1) \- Win%(eval\_2) \>= 15% (only move that maintains the advantage, wins, or saves the game).  
     * c) Real stakes: legal\_moves\_count \> 1 AND 15% \<= Win%(eval\_1) \<= 85% (or saving a forced mate).  
   * IF all 3 conditions are met → Assign Critical (\!) and stop.  
   * ELSE → Proceed to Step 5\.  
5. **Step 5 — Best Move Check (Best)**:  
   * IF move\_played \== best\_move\_1 OR ΔWin% \== 0% → Assign Best (★) and stop.  
   * ELSE → Proceed to Step 6\.  
6. **Step 6 — Threshold-Based Classification (ΔWin%)**:

Insert a 2-column table (ΔWin% Range \| Assigned Category):

* 0% \< ΔWin% \< 2% \| Excellent (👍)  
* 2% \<= ΔWin% \< 5% \| Okay (✓)  
* 5% \<= ΔWin% \< 10% \| Inaccuracy (?\!)  
* 10% \<= ΔWin% \< 20% \| Mistake (?)  
* ΔWin% \>= 20% \| Blunder (??)

## **3.4 Sacrifice Detection Sub-Algorithm (Brilliant Criterion)**

Reference material scale: Pawn \= 1, Knight \= 3, Bishop \= 3, Rook \= 5, Queen \= 9\.

7. **Exposed Piece Identification**: After move\_played, detect any allied piece (excluding standard pawns, or including key pawns) left en prise on its destination square or elsewhere on the board.  
8. **Static Exchange Evaluation (SEE)**: Simulate the direct capture sequence on the threatened square. A sacrifice is detected if the immediate apparent material loss is at least 2 points (e.g., offering the exchange, a minor piece, or a Queen).  
9. **Tactical Validation**: The sacrifice is confirmed only if the full-depth engine evaluation remains optimal (ΔWin% \<= 2%), proving that the material loss is compensated tactically or positionally.  
10. **Anti-False-Positive Filters**: Exclude obvious pawn promotions, immediate equal trades, and positions where the player already held a decisive advantage (\> \+400 cp).

## **3.5 Global Accuracy Calculation Pipeline**

11. **Filtering**: Iterate over all moves played by the player (moves classified as Theory can either be scored at 100% or excluded from the denominator depending on configuration).  
12. **Per-Move Score**:  
    Accuracy\_move \= clamp(103.1668 × exp(-0.04354 × ΔWin%) \- 3.1669, 0, 100\)  
13. **Volatility Weighting (Recommended Method)**:  
    * Split the game's Win% curve into sliding windows (e.g., 4 to 6 half-moves).  
    * Compute the standard deviation (volatility) of Win% on each window to assign higher weight to sharp, tactical positions and lower weight to quiet or dead positions.  
14. **Final Aggregation**: Combine the volatility-weighted mean and the harmonic mean of per-move accuracies, then round to 1 decimal place (e.g., 84.6%) for each player.

## **3.6 Decision Flowchart (Textual Diagram)**

```
[Played Move] → In Opening Book?
  ├── YES → Theory (📖)
  └── NO → Compute Win%_before, Win%_after, ΔWin%, and MultiPV Gap (Best1 - Best2)
        ├── Forced Mate Edge Case (Missed / Allowed Mate)?
        │     ├── YES → Apply Mate Exception Rule (Best / Excellent / Mistake / Blunder)
        │     └── NO → Valid Material Sacrifice + Win%_before < 85% + Win%_after >= 40% + ΔWin% <= 2%?
        │           ├── YES → Brilliant (!!)
        │           └── NO → (BestMove1 or ΔWin% <= 1%) AND (Win%(Best1) - Win%(Best2)) >= 15%?
        │                 ├── YES → Critical (!)
        │                 └── NO → BestMove1 or ΔWin% == 0%?
        │                       ├── YES → Best (★)
        │                       └── NO → Apply ΔWin% Threshold Table (Excellent / Okay / Inaccuracy / Mistake / Blunder)
```

## **3.7 Configurable Constants and Thresholds**

Insert a 3-column table (Parameter \| Default Value \| Role):

* **MULTIPV** \| 2 \| Number of principal variations computed by the engine to detect Critical moves.  
* **WIN\_LOSS\_EXCELLENT** \| 2% \| Maximum ΔWin% threshold to classify a move as Excellent.  
* **WIN\_LOSS\_OKAY** \| 5% \| Maximum ΔWin% threshold to classify a move as Okay.  
* **WIN\_LOSS\_INACCURACY** \| 10% \| Maximum ΔWin% threshold to classify a move as Inaccuracy.  
* **WIN\_LOSS\_MISTAKE** \| 20% \| Maximum ΔWin% threshold to classify a move as Mistake (above \= Blunder).  
* **CRITICAL\_SECOND\_MOVE\_GAP** \| 15% \| Minimum Win% gap between the 1st and 2nd best moves for Critical.  
* **BRILLIANT\_MAX\_WIN\_BEFORE** \| 85% \| Maximum Win% before the move to prevent Brilliant awards in already winning positions.  
* **BRILLIANT\_MIN\_WIN\_AFTER** \| 40% \| Minimum Win% after the move for a sacrifice to qualify as Brilliant.  
* **BRILLIANT\_MIN\_MATERIAL\_LOSS** \| 2 points \| Minimum apparent material loss (SEE) required to qualify as a sacrifice.

# **4\. Design and User Experience (UX/UI)**

* **Clean & Modern Aesthetic**: Minimalist, uncluttered interface with generous whitespace, clear visual hierarchy, and subtle micro-interactions that keep the focus on the chessboard and analytical insights.  
* **Liquid Glass Accents**: Translucent, layered "Liquid Glass" surfaces featuring soft backdrop blur, delicate specular edge highlights, and subtle depth/refraction—applied tastefully to floating HUD panels, navigation bars, modals, and summary cards without overwhelming the interface.  
* **Theme**: Dark Mode by default to maximize contrast with both the colored move classification badges and luminous glass borders.  
* **Readability & Contrast**: Strictly consistent color coding across the board, move list, evaluation graph, and summary table, paired with high-contrast typography so translucent surfaces never compromise legibility.  
* **Responsive Layout**: 2-column layout on desktop (Chessboard \+ Eval Bar on the left, Analysis Panel / Summary Table on the right) and a streamlined stacked layout on mobile.  
* **Cinematic Aesthetic (3D Mode)**: Studio-grade dark ambiance with volumetric lighting, matte/glossy piece contrast, Liquid Glass spatial HUD overlays using minimalist monospace typography for live data (clocks, moves, ratings), and fluid visual transitions.

# **5\. Development Roadmap**

1. **Phase 1 — MVP (Core Engine & UI)**: PGN import; analysis engine integration; implementation of Win%, accuracy, and 9-category classification algorithms; chessboard, evaluation bar, and comparative summary table display.  
2. **Phase 2 — Integrations & Convenience**: Direct game import via Chess.com and Lichess usernames; accurate opening detection (ECO names \+ Theory category); interactive evaluation graph and shareable report image export; initial 3D board view with smooth piece animations and camera presets.  
3. **Phase 3 — Advanced Features**: User accounts and analyzed game history; training/retry mode on personal mistakes (Blunders / Mistakes); AI-generated (LLM) natural-language explanations detailing why a move is a mistake or a brilliant move; full Cinematic 3D Broadcast Mode (volumetric lighting, dramatic capture/checkmate physics, floating streamer HUD, and clip export).

