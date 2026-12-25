# CourtVision Multi-Agent Workflow — Technical Report & Performance Forecast

**Date:** 2026-12-25  
**Repository:** `PDub1101/court-vision`  
**Live Baseline (prior to upgrade):** Balance **\$967.70** · `38W–35L–0P` (`52.1%` win rate) · Active DD **`0.0%`** (reset watermark `2026-11-28`, all-time max DD `-25.07%`) · CLV **`-1.33` pts** (`12.5%` beat rate) · Active open wager: **Los Angeles Lakers -3.5** (`\$13.55`, untouched).

---

## 1. Executive Summary

CourtVision has been upgraded from a **single-prompt veto call** (`audit_with_gemini`) into a **lean, short-circuiting 5-stage multi-agent workflow** with an async **Morning Post-Mortem Loss Analyst**, split **`morning` / `pretip` CI modes**, morning-to-pre-tip **line-movement tracking**, **ESPN athlete-level injury enrichment**, and **ledger-safe deployments**.

Key architectural decisions:
- **Math stays in Python.** Agents never invent spreads from scratch and never modify bankroll sizing (`src/bankroll_manager.py` remains the sole Quarter-Kelly sizing authority).
- **Zero-double-counting injury valuation.** The Medic explicitly sees each injured player's `PPG`, `MPG`, `status date`, `longComment`, and **`missed_last_5`** games—so long-term absences already reflected in trailing Holt EWMA ratings receive `0.0` instead of being double-counted.
- **Clamped, damped re-scoring.** Medic point adjustments are clamped to `[-8.0, +8.0]` per team and damped at **`0.5×`** (capped at `[-6.0, +6.0]` net applied pts) inside Stage 1.5 before Student-t `P(Cover)` and `+EV%` are recomputed.
- **Short-circuit funnel.** Early vetoes stop the pipeline immediately, cutting unnecessary LLM calls and latency.
- **Live-ledger protection.** `deploy_courtvision.py` now defaults to **code/UI/workflow/docs only**, preventing accidental overwrites of live bets or bankroll history managed by GitHub Actions.
- **Free-tier compatible.** Uses ESPN's free public APIs and Gemini Flash-Lite (`gemini-3.5-flash-lite` → `gemini-3.1-flash-lite` → `gemini-3.8-flash` LOW thinking), costing **\$0/month** on the Free Tier (or **<\$1/month** on Paid Tier).

---

## 2. End-to-End Architecture

```mermaid
flowchart TD
    subgraph AM["Morning Run — 8:07 AM EST (--mode morning)"]
      G["Auto-Grader (ESPN Final + Closing Line + Boxscore)"] --> PM["Agent 4: Loss Post-Mortem Analyst (LOSSES only)"]
      PM --> DB["data/decision_basis.json (loss_attribution)"]
      SNAP["Save Opening/Morning Spreads"] --> LS["data/line_snapshots.json (7-day rolling)"]
    end

    subgraph EVE["Pre-Tip Run — 6:15 PM EST (--mode pretip)"]
      S0["Stage 0: Python Quant Pre-Filter (SRS + Holt + Ridge, 2.5–11.0 pt band, top 6)"] --> ENR["Enrich Matchup Injuries (PPG, MPG, missed_last_5) + Schedule Density + Line Move"]
      ENR --> A1["Agent 1: The Medic (Unpriced Injury Delta & Uncertainty)"]
      A1 --> S15["Stage 1.5: Python Re-Score (0.5× damped delta, Student-t P(Cover), +EV%)"]
      S15 -->|"veto / HIGH unc / P(Cover)<54% / edge outside 3.0–7.5"| V1["Short-Circuit VETO (0 Scout/Chair calls)"]
      S15 -->|"passes gate"| A2["Agent 2: The Scout (Line Move Steam & Fatigue)"]
      A2 -->|"scout_veto"| V2["Short-Circuit VETO (0 Chair calls)"]
      A2 -->|"cleared"| A3["Agent 3: The Risk Chair (Final Binary BET / VETO)"]
      A3 -->|"BET (1U max)"| BM["bankroll_manager.py (Capped Quarter-Kelly, 0.5%–2.0%)"]
    end
```

---

## 3. Component & Agent Specifications

### Stage 0 — Quantitative Pre-Filter & Enrichment (`src/quant_model.py`, `src/data_fetcher.py`)
- Evaluates the full daily NBA slate with `courtvision_srs_ridge_v3` (Opponent-Adjusted SRS + Damped Holt EWMA + Chronological Ridge + 60% Market-Line Shrinkage).
- Routes candidates in the **`2.0–11.0` pt raw edge band** (up to **8 candidates/day**, sorted by edge) into the multi-agent funnel (Active Lab preset: `EDGE_THRESHOLD = 2.5` pts, `MIN_COVER_PROB = 53.0%`).
  - `2.5–3.0` pt borderline plays can be checked for returning-star boosts.
  - `7.5–11.0` pt extreme gaps can be audited for *opponent* injuries rather than blind-blocked.
- Enriches each candidate matchup **only** (never the full 30-team injured pool):
  - **ESPN Injuries API (`get_live_nba_injuries`)**: preserves `athlete_id`, `position`, `date`, `shortComment`, `longComment`, `injury_type`, `injury_detail`, and `return_date`.
  - **ESPN Athlete Overview API (`enrich_matchup_injuries`)**: cached per run (`_ATHLETE_OVERVIEW_CACHE`, parallel `max_workers=8`, `timeout=6s`), pulling regular-season `PPG`, `MPG`, `GP`, `REB`, `AST` and computing **`missed_last_5`** by comparing `gameLog.events` dates against the team's last 5 completed games.
  - **Schedule Density (`compute_schedule_density`)**: `rest_days`, `is_b2b`, `is_3_in_4`, `is_4_in_6`, and trailing `road_trip_games`.
  - **Market Movement (`data/line_snapshots.json`)**: compares morning opening consensus spread vs pre-tip consensus spread to compute `pick_line_move_pts` (positive = moved *toward* pick; negative = sharp steam *against* pick) and `cross_book_spread_range`.

### Agent 1 — The Medic (`src/agents/medic.py`)
- **Role:** Quantify **only new, unpriced** rotation absences relative to the last 5 games and flag Questionable/Day-To-Day star variance.
- **Strict JSON schema:**
  - `home_unpriced_injury_pts` (`[-8.0, 8.0]`)
  - `away_unpriced_injury_pts` (`[-8.0, 8.0]`)
  - `key_questionable` (`[{player, team, est_swing_if_out}]`)
  - `uncertainty_level` (`"LOW" | "MEDIUM" | "HIGH"`)
  - `medic_veto` (`bool`)
  - `summary` (`str`)
- **Active Lab policy:** Hard `medic_veto = True` applies strictly to **confirmed `Out` / `Doubtful`** fresh star/key-starter absences (`missed <= 2/5`). **`Questionable` / `Day-To-Day`** stars receive a probabilistic point haircut (`-1.5` to `-3.0` pts) + `uncertainty_level = "MEDIUM"` (triggering the `+1.0` pt `SE_pred` bump and smaller Quarter-Kelly stake) instead of an automatic veto.
- **Hard Python guardrail:** Even if the LLM fails to flag it, Python forces `medic_veto = True` and `uncertainty_level = "HIGH"` if a **`≥ 22 PPG` player on the recommended side** is `Out` or `Doubtful` with **`missed_last_5 <= 1`**.

### Stage 1.5 — Deterministic Python Re-Score (`src/quant_model.py:apply_medic_injury_adjustment`)
- Clamps `home_delta` and `away_delta` to `[-8.0, +8.0]`, computes `net = home_delta - away_delta`, and applies **`0.5×` damping** (clamped to `[-6.0, +6.0]`) to `expected_home_margin`.
- Widens `SE_pred` by **`+1.0` pt** when `uncertainty_level == "MEDIUM"` (penalizing unresolved rotation variance).
- Recomputes `shrunk_home_margin`, `shrunk_edge_points`, push-aware Student-t **`P(Cover)`**, **`+EV%`**, and **`quarter_kelly_pct`**.
- **Short-circuit gate:** Stops immediately and returns `VETO` if any of these fail:
  - `medic_veto == True`
  - `uncertainty_level == "HIGH"`
  - `adj_raw_edge < 2.5` pts or `adj_raw_edge > 7.5` pts
  - `adj_cover_prob < 53.0%` or `adj_ev_pct <= 0.0%`

### Agent 2 — The Scout (`src/agents/scout.py`)
- **Role:** Audit non-injury traps that cleared The Medic & Stage 1.5.
- **Inputs:** Morning-to-pre-tip line movement (`pick_line_move_pts`), `cross_book_spread_range`, `is_b2b` / `is_3_in_4` / `is_4_in_6` / `road_trip_games`, `rest_diff`, and `learned_rules`.
- **Strict JSON schema:** `steam_against_pick` (`bool`), `fatigue_risk` (`LOW|MEDIUM|HIGH`), `triggered_rule_ids` (`list[str]`), `scout_veto` (`bool`), `summary` (`str`).
- **Hard Python guardrails:**
  - Forces `scout_veto = True` (`RULE-STEAM-GUARD`) if `has_opening_snapshot == True` and `pick_line_move_pts <= -2.0` pts (sharp reverse steam against pick).
  - Forces `scout_veto = True` (`RULE-REST-003`) if away team is on a B2B with rest disadvantage and post-Medic `P(Cover) < 56.5%`.

### Agent 3 — The Risk Chair (`src/agents/chair.py`)
- **Role:** Final holistic adjudication weighing post-Medic quant telemetry, Medic summary, Scout summary, and active structural rules.
- **Strict JSON schema:** `verdict` (`BET|VETO`), `confidence` (`1–100`), `recommended_units` (`0|1`), `triggered_rule_id`, `reasoning`.
- **Hard guard:** Always clamps `recommended_units` to `1` for `BET` and `0` for `VETO`; final dollar sizing is controlled strictly by `src/bankroll_manager.py`.

### Agent 4 — Morning Post-Mortem Loss Analyst (`src/agents/postmortem.py`)
- **Runs ONLY during morning grading and ONLY on settled `LOST` bets.**
- Reuses the single ESPN `summary?event={id}` request in `src/grader.py` to obtain both closing spread (`CLV`) and boxscore (`FG%`, `3P%`, `FT%`, `TOV`, `REB`, `DNPs`, top 3 scorers).
- Tags each loss inside `decision_basis.json` → `diagnostics.residual_history[].loss_attribution` as one of: `SHOOTING_VARIANCE`, `UNPRICED_INJURY`, `MARKET_STEAM_MISS`, `SCHEDULE_FATIGUE`, or `MODEL_MISS`.

### Shared LLM Client & Fallback Chain (`src/agents/client.py`)
1. `gemini-3.5-flash-lite` (`timeout=15s`, `attempts=3`, `initial_delay=1.0s`)
2. `gemini-3.1-flash-lite` (`timeout=15s`, `attempts=2`, `initial_delay=1.0s`)
3. `gemini-3.8-flash` (`timeout=20s`, `attempts=1`, `thinking_level="LOW"`)
4. Deterministic per-agent fallback (strictly preserves star-injury, steam, and fatigue guardrails if the API is unreachable).

---

## 4. Automation Cadence, Safety & Dashboard Visibility

- **GitHub Actions (`.github/workflows/daily_courtvision.yml`):**
  - `7 13 * * *` UTC (8:07 AM EST) → `python update_model.py --mode morning` (grades bets, runs Loss Post-Mortem Analyst, captures opening/morning lines into `data/line_snapshots.json`, exports dashboard).
  - `15 23 * * *` UTC (6:15 PM EST) → `python update_model.py --mode pretip` (runs full multi-agent funnel, places approved paper wagers, exports dashboard).
  - `workflow_dispatch` accepts an explicit `mode` choice (`pretip`, `morning`, `all`).
- **Safe Local Deployments (`deploy_courtvision.py`):**
  - Defaults to uploading **code, workflow, UI, and docs only**—live `data/bankroll_state.json`, `data/decision_basis.json`, `data/line_snapshots.json`, and `courtvision_data.js` remain untouched on GitHub unless `--include-state` is explicitly passed.
- **Dashboard UI (`index.html`, `app.js`, mirrored to `docs/`):**
  - Each evaluated pick now shows color-coded **Medic**, **Scout**, and **Chair** pills plus an expandable `<details>` **Agent Trace** drawer displaying raw vs post-Medic `P(Cover)`, applied injury delta, line movement, call count, and latency.
  - Backwards-compatible with older evaluations that have no `agent_trace`.

---

## 5. Estimated AI Usage, Latency & Cost

| Metric | Morning Run | Pre-Tip Run | Monthly Total |
|---|---|---|---|
| **LLM Calls** | 0–1 (losses only) | ~4–12 (with short-circuits) | ~150–360 calls |
| **Tokens (in / out)** | ~0–1.5k / 0–250 | ~6k–18k / 1.2k–3.6k | ~200k–550k in / ~40k–110k out |
| **Runtime Added** | ~0–1 sec | ~3–10 sec | negligible CI minutes |
| **Cost (Free Tier)** | \$0 | \$0 | **\$0.00 / month** |
| **Cost (Paid Flash-Lite)** | <\$0.001 | <\$0.01 | **<\$1.00 / month** |

---

## 6. Performance Prediction: Multi-Agent Workflow vs. Previous Single-Prompt Structure

> **Honest framing:** No LLM layer can turn a poorly calibrated base model into a 60% ATS printer overnight—in NBA spreads, the ceiling is tight (`53%–56%` ATS is sharp). The biggest realistic gains come from **eliminating negative-EV adverse-selection bets** rather than finding dozens of brand-new plays.

| Metric | Old Structure (Single Prompt) | Predicted Multi-Agent Structure | Expected Direction & Why |
|---|---|---|---|
| **Closing Line Value (CLV)** | **`-1.33` pts** (`12.5%` beat rate) | **`-0.5` to `+0.3` pts** (`35%–50%` beat rate) | **Biggest win.** Medic stops double-counting old injuries & catches fresh star absences (`missed_last_5`), while Scout blocks `≤ -2.0` pt reverse steam. |
| **Bet Volume** | ~`0.7–1.0` bets/day (v3) | ~`0.4–0.8` bets/day (slightly more selective) | Slightly fewer total bets because Questionable-star traps and steam-against plays get short-circuited; occasional new plays when *opponent* injuries or returning stars pass re-score. |
| **Win Rate (ATS)** | `52.1%` overall (small v3+ sample) | **`52.5%–54.5%`** over 100+ bets | +1% to +2.5% lift primarily by filtering out 3–5 bad "blind into injury/steam" losses per 50 bets. |
| **ROI (at -110 vig)** | `-3.23%` (dragged down by legacy pre-v3 sizing) | **`+0.2%` to `+4.0%`** target band over 100–200 bets | Breakeven at `-110` is `52.38%`. Eliminating negative-CLV traps flips expected value from slightly negative to marginally positive. |
| **Drawdown / Variance** | Hit `-25.07%` (mostly pre-v3 \$40 bets) | Smoother curve (max DD ~`8%–15%`) | Combined effect of Quarter-Kelly sizing, `SE_pred` bump on `MEDIUM` uncertainty, and fewer unpriced blowout losses. |
| **Diagnostics & Learning** | Unstructured free-text rules | Structured `loss_attribution` tags | Over 30–60 settled losses you can directly measure whether `UNPRICED_INJURY` or `MARKET_STEAM_MISS` losses drop. |

### Key Risks & Calibration Milestones
1. **Small-sample noise (first 20–30 bets):** Variance on 30 NBA bets is roughly ±9% win rate. Judge early success by **CLV improvement first** (moving from `-1.33` toward `0.0+`), not 1-week W/L record.
2. **Damping calibration (`0.5×`):** If the Medic consistently over- or under-corrects point swings vs closing lines, tune `injury_damping` in `src/agents/orchestrator.py` (e.g., `0.3` conservative vs `0.7` stronger) after 30+ audited candidates.
3. **Line-move snapshot timing:** `morning` runs at 8:07 AM EST when some sportsbooks haven't posted every spread yet (especially via ESPN fallback). Adding `THE_ODDS_API_KEY` to GitHub Secrets will make morning snapshots and `cross_book_spread_range` markedly richer.
4. **Questionable-star conservatism:** On games like the Dec 24 Lakers -3.5 (`Luka Doncic Day-To-Day`), the Medic may occasionally veto a game where the star ultimately plays and covers. That is an intentional trade-off: avoiding unpriced `±6` pt coin-flips protects long-term bankroll growth and CLV.
