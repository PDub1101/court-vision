# CourtVision Checkpoint Audit Playbook

**Purpose:** Reusable Standard Operating Procedure (SOP) for auditing CourtVision's **Multi-Agent + Active Lab** betting performance at statistically meaningful milestones.  
**How to use:** In any future chat, say:  
> `"Run Checkpoint <1|2|3> audit using CourtVision_v3_Checkpoints.md"`

---

## 1. Cohort Baseline & Frozen Configuration

- **Multi-Agent Active Lab launch timestamp:** `2026-12-25T22:36:00Z`
- **How to isolate the Multi-Agent cohort cleanly:** Filter `settled_bets` in `data/bankroll_state.json` where `bet.get("agent_trace") is not None` (excludes legacy pre-upgrade and single-prompt bets).
- **Snapshot at creation (`2026-12-28`):**
  - First `5` multi-agent bets settled: **`3W–2L`** (**`+$12.44`** net), CLV values **`[+0.5, 0.0, 0.0, 0.0, 0.0]`** (avg **`+0.10` pts**, `0` negative CLV).
  - All-time ledger (including legacy pre-v3 bets): `$966.59`, `41W–38L–0P` (`51.9%`), active drawdown `0.11%` (reset watermark `2026-11-28`), overall tracked CLV `-0.98` pts (`20.0%` beat rate).
- **Frozen Active Lab Parameters:**
  - `EDGE_THRESHOLD = 2.5` pts
  - `CANDIDATE_PREFILTER_EDGE = 2.0` pts
  - `MAX_PLAUSIBLE_EDGE = 7.5` pts (`MAX_AGENT_AUDIT_EDGE = 11.0` pts for Medic review)
  - `MIN_COVER_PROB = 0.530` (`53.0%`, ~`+1.2%` EV minimum at `-110`)
  - `market_prior_weight = 0.60`
  - `injury_damping = 0.5` (`applied_home_delta` clamped to `[-6.0, +6.0]`, team deltas clamped to `[-8.0, +8.0]`)
  - `MAX_DAILY_CANDIDATES = 8`
  - Medic policy: hard veto on **confirmed fresh `Out`/`Doubtful` stars** (`missed_last_5 <= 2`, hard Python guardrail at `>= 22 PPG` & `missed_last_5 <= 1`); probabilistic haircut + `MEDIUM` uncertainty (`+1.0` pt `SE_pred` bump) for **`Questionable`/`Day-To-Day`** stars.
  - Scout policy: hard veto on `<= -2.0` pt reverse morning-to-pre-tip steam (`RULE-STEAM-GUARD`) and marginal away B2B fatigue (`RULE-REST-003`).
  - Staking: Capped Quarter-Kelly (`0.5%–2.0%` per bet, `10%` max exposure, `15%` throttle, `25%` halt).

### Plumbing Changelog (Golden Rule Compliant — Zero Strategy Changes)
- **`2026-12-30` (Operational Fix Only):**
  - Added an **8-hour pre-tip wagering window** (`MAX_HOURS_BEFORE_TIPOFF = 8.0` in `update_model.py` and `src/bankroll_manager.py`). Opening lines for games `> 8h` away are still saved into `data/line_snapshots.json`, but wagering waits until real pre-tip runs so **The Scout** sees real opening-to-pre-tip steam.
  - Switched `.github/workflows/daily_courtvision.yml` mode selection from cron-string matching to **actual UTC hour** (`11–17 UTC` = `morning`, otherwise `pretip`) and staggered pre-tip crons (`20:17` & `22:47 UTC`) to absorb GitHub Actions cron lag (~270 Odds API credits/month, still well inside the 500-credit free tier).
  - **All Active Lab strategy thresholds remained 100% frozen.**
- **`2026-12-31` (Dual-Scheduler & Dedupe Hardening — Operational Fix Only):**
  - Fixed cross-provider double-bet bug in `src/bankroll_manager.py`: added `_same_game_window()` matching `game_id` **or** normalized matchup within `±1` calendar day (catching Odds API hex ID vs ESPN `espn_nba_...` ID across UTC midnight) and stored `commence_time` on every new/synced bet.
  - Added `residual_history` dedupe guard (`bet_id` and `(date, matchup)`) in `src/gemini_veto.py`, `±1` day snapshot lookup in `src/data_fetcher.py`, and expanded `-1d/0d/+1d` grader date window in `src/grader.py`.
  - Added `concurrency: courtvision-pipeline` lock in `.github/workflows/daily_courtvision.yml` and `--mode auto` (UTC-hour based) default in `update_model.py`.
  - Updated `master_daily_sync.py` so local failover skips re-running CourtVision whenever GitHub Actions already updated `< 3h` ago, pulls `data/line_snapshots.json`, invokes `--mode auto` if acting as failover, and mirrors `index.html`/`app.js` to the portfolio hub.
  - **Known duplicate bet to note/exclude at Checkpoint 1:** `Boston Celtics @ Chicago Bulls` (`Chicago Bulls +12.5`, `2026-12-30 21:31:00`, `-$6.52`, placed by local ESPN fallback before this guard). Also note `decision_basis.json` `TS = -3.88` (`RETRAIN_ALERT`) was inflated by that duplicate residual and the pre-fix Kings blowout — leave Ridge weights frozen until Checkpoint 1/2 per the Golden Rule.
  - **All Active Lab strategy thresholds remained 100% frozen.**

---

## 2. The Golden Rule: Freeze Strategy Parameters Between Checkpoints

> **Do NOT touch model or betting-strategy thresholds between checkpoints.**  
> Fix broken plumbing anytime, but judge the strategy only after a clean, un-mixed sample of settled bets.

### Why this matters
NBA spread outcomes are noisy in small batches. A genuinely winning `54%` model will routinely go `2–6` or `6–2` in any random week. If you tighten thresholds after a 3-loss streak or loosen them after a 4-win streak, you end up mixing half a dozen versions inside one ledger and can never tell whether changes helped or just chased random variance.

### Clear Boundary

| Allowed Anytime (**Plumbing / Ops Fixes**) | Forbidden Between Checkpoints (**Strategy / Model Tweaks**) |
|---|---|
| Fixing GitHub Actions cron delays or wrong `morning`/`pretip` mode selection | Changing `EDGE_THRESHOLD`, `CANDIDATE_PREFILTER_EDGE`, or `MIN_COVER_PROB` |
| Repairing broken ESPN / Odds API parsers or HTTP timeouts | Changing `market_prior_weight` or `injury_damping` |
| Fixing silent LLM fallbacks or swapping a deprecated/outage Gemini model | Making Medic, Scout, or Risk Chair prompts stricter or looser |
| Fixing UI rendering bugs, deploy script safety, or grading mismatches | Changing Quarter-Kelly caps, drawdown floors, or `MAX_DAILY_CANDIDATES` |
| Updating stale/expired API keys | Retraining `train_model.py` or editing `learned_rules` based on a short streak |

*(Exception: If a severe bug is literally leaking invalid bets—e.g. past-posting live games or betting wrong-side spreads—halt/fix immediately and log a new cohort start timestamp.)*

---

## 3. Standard Pre-Audit Data Pull Procedure (For the AI Auditor)

When asked to run a checkpoint audit, **always follow these exact steps first:**

1. **Pull LIVE remote data from GitHub (`PDub1101/court-vision`)** — never rely on stale local copies:
   - `https://api.github.com/repos/PDub1101/court-vision/contents/data/bankroll_state.json`
   - `https://api.github.com/repos/PDub1101/court-vision/contents/data/decision_basis.json`
   - `https://api.github.com/repos/PDub1101/court-vision/contents/data/line_snapshots.json`
   - `https://api.github.com/repos/PDub1101/court-vision/actions/runs?per_page=30` (to check cron delays, mode mismatches, or failed jobs)
   - Note: Handle large JSON files via `download_url` if GitHub omits inline base64 `content`.
2. **Always split reporting into two separate columns:**
   - **Multi-Agent Active Lab Cohort Only:** `b.get("agent_trace") is not None`
   - **All-Time Combined Ledger:** all settled bets (context only — never let legacy pre-v3 `$40` bets distort multi-agent evaluation)
3. **Check data integrity before drawing conclusions:**
   - Confirm how many bets in the cohort actually have non-null `closing_line` / `clv_points`.
   - Confirm `gemini_model` distribution (flag if `deterministic_fallback` rate > `10%`).
   - Do **not** edit code, change parameters, or modify `data/bankroll_state.json` during an audit unless the user explicitly approves changes afterward.

---

## 4. Checkpoint 1 — 25–30 Settled Multi-Agent Bets (~2–3 Weeks)

**Goal:** *Process, Pipeline Health & CLV Sanity Check.*  
> **Warning:** **Do NOT judge win/loss record or ROI here.** At `n = 30`, standard binomial noise is roughly **±9% win rate** (1 standard error = $\sqrt{0.5 \times 0.5 / 30} \approx 9.1\%$). A sharp `54%` edge routinely lands anywhere from `13–17` to `19–11`.

### Metrics to Compute (Multi-Agent Cohort)
1. **Sample & Pace:** Settled count (`W-L-P`), average bets/day, % of days with `0` bets.
2. **Closing Line Value (CLV):** Mean `clv_points`, median `clv_points`, % beating close (`clv_points > 0`), % pushing close (`== 0`), % losing to close (`< 0`).
3. **Pipeline & LLM Health:**
   - % of bets using live Gemini (`gemini-3.5-flash-lite` / `3.1-flash-lite` / `3.8-flash`) vs `deterministic_fallback`.
   - Stage execution check (`medic`, `python_rescore`, `scout`, `chair`).
   - GitHub Actions cron latency & `morning` vs `pretip` mode accuracy (did delayed crons cause missed pre-tip slates?).
4. **Morning Post-Mortem Loss Attribution** (from `decision_basis.json` → `residual_history` entries with `loss_attribution`):
   - Counts and shares of `SHOOTING_VARIANCE`, `UNPRICED_INJURY`, `MARKET_STEAM_MISS`, `SCHEDULE_FATIGUE`, `MODEL_MISS`.
5. **Odds & Snapshot Health:** Are `data/line_snapshots.json` morning snapshots populating cleanly before pre-tip runs?
6. **Pre-Fix vs. Post-Fix Timing Split:** Compare CLV on the initial ~12 pre-fix overnight-placed bets (`date_placed` before `2026-12-30T08:00:00Z`) vs. post-fix true-pre-tip bets (`<= 8h` before tipoff) to confirm the 8-hour window eliminated false `0.0` steam checks.

### Decision Matrix

| Signal | Criteria | Allowed Action |
|---|---|---|
| **GREEN — Stay the Course** | Avg CLV **`≥ 0.0` pts** (or ≥ 35% beat rate), fallback rate `< 10%`, losses mostly `SHOOTING_VARIANCE` or `MODEL_MISS` | Keep ALL strategy knobs frozen. Proceed to Checkpoint 2. Fix any pure cron/plumbing quirks only. |
| **YELLOW — Targeted Check** | Avg CLV between **`-0.5` and `0.0` pts**, OR repeated `UNPRICED_INJURY` / `MARKET_STEAM_MISS` tags, OR fallback rate `> 10%` | Fix plumbing/fallbacks immediately; inspect the specific losing `UNPRICED_INJURY` or `MARKET_STEAM_MISS` games. Only adjust Medic/Scout if a clear systemic bug is proven. |
| **RED — Early Intervention** | Avg CLV **`< -0.5` pts** across 25–30 tracked closing lines **OR** widespread broken plumbing (e.g., missed slates, stale spreads, high fallback rate) | Pause strategy expansion and diagnose root cause (line staleness, Medic double-counting/missing news, or Scout snapshot failure). Log a new cohort timestamp if parameters change. |

---

## 5. Checkpoint 2 — 75–100 Settled Multi-Agent Bets (~6–8 Weeks)

**Goal:** *Primary Format Reevaluation — Keep & Expand vs. Tune vs. Overhaul.*  
At `n = 100`, binomial standard error shrinks to **±5.0%**, and CLV + attribution telemetry have real diagnostic power.

### Metrics to Compute (Multi-Agent Cohort)
1. **Core Performance:**
   - Settled `W-L-P`, ATS Win Rate %, `±1 SE` band, total staked, net P&L, ROI % (benchmark: `-110` breakeven = **`52.38%`**).
   - Compare actual win rate vs average pre-game model `cover_prob_pct` (calibration gap).
2. **CLV Quality:** Mean `clv_points`, CLV beat %, CLV distribution by edge bucket (`2.5–3.5` pts vs `3.5–5.0` pts vs `5.0–7.5` pts).
3. **Agent Calibration Diagnostics:**
   - **Medic (`agent_trace.medic` & `rescore`):** Compare `applied_home_delta` sign/size against `clv_points` and final margin residual. Did `MEDIUM` uncertainty bets (Questionable/Day-To-Day stars) perform noticeably worse than `LOW` uncertainty bets?
   - **Scout (`agent_trace.scout`):** Compare `pick_line_move_pts` and fatigue flags (`is_b2b`, `is_3_in_4`) against outcomes and CLV.
   - **Post-Mortem Loss Breakdown:** Exact % share of each `loss_attribution` category across all settled cohort losses.
4. **Risk & Sizing Health:** Max cohort drawdown %, peak balance, Quarter-Kelly bet size distribution, `in_play_exposure_percent`, and `tracking_signal` in `decision_basis.json`.
5. **Decision Basis Check:** Current `out_of_sample_rmse`, `interval_coverage_50/80/95_pct` vs nominal targets (`50% / 80% / 95%`).

### Decision Matrix

| Verdict | Criteria | Recommended Next Step |
|---|---|---|
| **GREEN — Keep & Expand** | Avg CLV **`> 0.0` pts** AND (Win Rate **`≥ 52.5%`**, OR Avg CLV **`≥ +0.4` pts** with Win Rate `50%–52.4%`) | Freeze spread engine as-is. Ready to build the **Injury-Vacuum Player Props Desk** (separate sub-ledger, targeted to Medic-flagged fresh star absences). |
| **YELLOW — Tune & Retrain** | Avg CLV flat (**`-0.3` to `+0.2` pts**) AND Win Rate **`49.0%–52.4%`** | Keep multi-agent architecture, then calibrate `injury_damping` (`0.3`–`0.7`), `market_prior_weight` (`0.55`–`0.70`), edge bucket floor, and retrain `src/train_model.py` on current-season games. Reset cohort tag after changes. |
| **RED — Reevaluate Core Format** | Avg CLV **`< -0.5` pts** AND Win Rate **`< 49.0%`** across 75–100 bets | Team-only trailing `SRS + Holt + Ridge` has likely hit its ceiling against sharp NBA spread markets. Either upgrade base features to **player-level lineup ratings** (e.g., EPM/BPM/RAPM weighted by active projected minutes) or **pivot primary capital toward softer Player Props**. |

---

## 6. Checkpoint 3 — 150–200+ Settled Multi-Agent Bets (~3–4 Months / End of Season)

**Goal:** *Long-Run Statistical Confidence & Segment Attribution.*  
At `n = 200`, standard error drops to **±3.5%** — enough to separate genuine edge from seasonal noise.

### Metrics to Compute
1. **Binomial / z-test vs. `-110` breakeven (`52.38%`):** Report exact z-score and one-sided p-value for ATS win rate exceeding `52.38%`.
2. **ROI Confidence Interval:** Point estimate ROI % and approximate `95%` confidence band.
3. **Stability Over Time:** Month-by-month breakdown of bet count, win rate %, ROI %, and mean CLV (check if edge is decaying as the season progresses or lines sharpen).
4. **Structural Split Diagnostics** (look for consistent losers or winners with `n >= 25` per bucket):
   - Home vs Away picks
   - Favorites (`line < 0`) vs Underdogs (`line > 0`)
   - Edge bucket (`2.5–3.5`, `3.5–5.0`, `5.0–7.5`)
   - Uncertainty tier (`LOW` vs `MEDIUM`)
   - Morning-to-pre-tip line move direction (`+` with pick vs `-` against pick)
5. **Final Verdict:** Production-ready / Minor calibration / Major architectural pivot / Sunset spread market in favor of Props.

---

## 7. Standard Audit Output Template (For the AI Auditor)

Every checkpoint audit response should follow this structure concisely:

```markdown
## Checkpoint <N> Audit — <YYYY-MM-DD>
- **Multi-Agent Cohort:** <N> settled (<W>-<L>-<P>) | <bets/day> | Since `2026-12-25T22:36:00Z`
- **All-Time Context:** <N_all> settled | Balance $<X> | Active DD <Y>%

### Key Metrics
| Metric | Multi-Agent Cohort | Target | Status |
|---|---|---|---|
| Avg CLV (pts) | ... | >= 0.0 | ... |
| CLV Beat Rate | ... | >= 35-40% | ... |
| ATS Win Rate (SE) | ... | >= 52.4% | ... |
| ROI % | ... | > 0.0% | ... |
| Gemini Fallback Rate | ... | < 10% | ... |
| Max Cohort Drawdown | ... | < 15% | ... |

### Diagnostics
- **Loss Attribution:** SHOOTING_VARIANCE / UNPRICED_INJURY / MARKET_STEAM_MISS / SCHEDULE_FATIGUE / MODEL_MISS
- **Pipeline / Cron Health:** ...
- **Medic / Scout Calibration:** ...

### Verdict: <GREEN | YELLOW | RED>
- **Reasoning:** (2–3 sentences grounded in the numbers above)
- **Recommended Action:** (Either "Keep frozen until next checkpoint" OR exact proposed change + reason)
```

---

## 8. Checkpoint History Log

| Checkpoint | Date | Cohort `n` | W–L–P | Win % | Avg CLV | CLV Beat % | Fallback % | Verdict | Notes / Changes Approved |
|---|---|---|---|---|---|---|---|---|---|
| Baseline | 2026-12-28 | 5 | 3–2–0 | 60.0% | +0.10 | 20.0% | 0.0% | *Pending CP1* | Initial launch check; noted GitHub cron delay quirk. |
| Plumbing Fix | 2026-12-30 | 7 settled / 5 active | 3–4–0 | 42.9% | +0.07 | 14.3% | 0.0% | *Frozen* | Added `<= 8h` pre-tip window + UTC-hour mode + `20:17`/`22:47 UTC` crons (0 strategy changes). |
| CP1 (25–30) | — | — | — | — | — | — | — | — | — |
| CP2 (75–100) | — | — | — | — | — | — | — | — | — |
| CP3 (150–200) | — | — | — | — | — | — | — | — | — |
