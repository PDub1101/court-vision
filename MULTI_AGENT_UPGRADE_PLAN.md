# CourtVision Upgrade Plan: Un-Halt & Lean Multi-Agent Workflow

Saved: **2026-12-19**  
Status: **Planned (not yet implemented)**

---

## 1. Current Bottlenecks to Fix First

### A. Permanent `DRAWDOWN_HALT` Deadlock
- **Where:** `src/bankroll_manager.py` (`DRAWDOWN_HALT_PCT = 25.0`, `calculate_risk_managed_stake()`) and `data/bankroll_state.json`.
- **What happened:**
  - All-time peak balance: **\$1,250.82** on **2026-11-23** (from pre-v3 \$40 bets).
  - 25% halt floor (`0.75 × \$1,250.82`): **\$938.12**.
  - Current balance: **\$937.29** (after the 2026-12-03 Chicago Bulls +4.5 loss of -\$9.47).
  - Current drawdown: **`25.07%`** (\$0.83 below the halt line) since **2026-12-04**.
  - Once triggered, `calculate_risk_managed_stake()` returns `stake = 0.0` (`DRAWDOWN_HALT`) for every pick, so the bankroll can never climb back above \$938.12 on its own.
  - Neither `index.html` nor `app.js` displays a halt/throttle banner, making the deadlock look like a cold streak.
- **Fix options:**
  1. Reset the drawdown peak watermark to the v3 era (e.g., track `peak_reset_date` in `data/bankroll_state.json` instead of scanning all legacy pre-v3 `equity_history`).
  2. Replace the permanent 0% hard halt with a micro-stake recovery tier (or add a manual resume flag) while keeping the 15% drawdown throttle.
  3. Add a clear `NORMAL` / `DRAWDOWN_THROTTLED` / `DRAWDOWN_HALT` status banner to `index.html` and `app.js`.

### B. Silent Gemini Fallback
- **Where:** `src/gemini_veto.py` (`audit_with_gemini()` → `fallback_context_check()`) and `.github/workflows/daily_courtvision.yml`.
- **What happened:** All 5 settled v3 bets (2026-11-28 through 2026-12-03) recorded the exact hardcoded `fallback_context_check()` string (`"Calibrated Student-t cover probability of ... passes injury & fatigue audit"`). Either `GEMINI_API_KEY` is missing in GitHub Actions Secrets, or the `gemini-3.8-flash` call (`timeout=12000`, `attempts=1`) failed/timed out and silently fell back to a raw headcount check (`>= 3` Out/Doubtful players), which misses a single injured superstar.
- **Fix:**
  1. Verify `GEMINI_API_KEY` is set in GitHub Actions Secrets and log explicit error details / status when fallback fires.
  2. Tune HTTP timeout/retry settings in `src/gemini_veto.py` and confirm the model endpoint succeeds in CI.
  3. Restrict LLM audits to the **6:15 PM EST pre-tip run** (`15 23 * * *`) rather than running them on the **8:07 AM EST grading run** (`7 13 * * *`).

### C. Quant Threshold Notes (Hold Off on Loosening)
- **Where:** `src/quant_model.py` (`EDGE_THRESHOLD = 3.0`, `MAX_PLAUSIBLE_EDGE = 7.5`, `MIN_COVER_PROB = 0.540`, `DEFAULT_MARKET_PRIOR_WEIGHT = 0.60`) and `data/decision_basis.json` (`residual_se_s = 14.93`).
- **Effective filter:** With `market_prior_weight = 0.60` and `residual_se_s = 14.93`, clearing `MIN_COVER_PROB = 0.540` requires `shrunk_edge >= ~1.50` pts — effectively **`raw_edge >= 3.75` pts** on half-point spreads (and ~`4.2–4.5` pts on integer spreads). This overrides `EDGE_THRESHOLD = 3.0`, leaving an active band of ~`3.75–7.5` pts.
- **Plan:** Keep thresholds tight until the halt deadlock and live injury audit are fixed. In the 6 days v3 ran before halting, it placed **5 bets (~0.8/day)**, while tracked Closing Line Value remained negative (`average_clv_points: -1.46`, `14.3%` CLV beat rate; `0.0, -2.0, 0.0, 0.0, -1.0` on the 5 v3 bets). Only consider nudging `MIN_COVER_PROB` down (e.g., `54.0% → 53.3%`) if volume stays low after 1–2 weeks of clean live runs.
- *(Note: On 2026-12-19 13:30 UTC, `courtvision_data.js` also had `0` games in `todays_slate` — normal if the morning run fires before lines are posted or on an off-day; the evening pre-tip run is the main wagering run.)*

---

## 2. Lean Multi-Agent Architecture

Keep pricing math in Python and restrict LLM agents to unstructured context the trailing Ridge/SRS/Holt model cannot see. Do **not** build an open-ended multi-agent debate loop to invent raw spreads.

```mermaid
flowchart LR
    S0["Stage 0: Python Quant Pre-Filter ($0)"] -->|"~2-5 candidates"| A1["Agent 1: The Medic (JSON)"]
    A1 -->|"net injury delta"| R["Python Re-Score (shrunk_edge, P(Cover), +EV%)"]
    R --> A2["Agent 2: The Scout (Optional Phase 2)"]
    A2 --> A3["Agent 3: The Risk Chair (BET / VETO)"]
    R -.->|"Minimal v1 path"| A3
```

### Stage 0 — Python Quant Pre-Filter (\$0 AI)
- Runs `SRS + Damped Holt + Ridge` (`src/quant_model.py`) across the full slate.
- Filters 10–15 games down to **~2–5 candidate games** (e.g., `raw_edge >= 2.5` pts, optionally routing `> 7.5` pt shocks into the Medic instead of blind-blocking them).
- Enriches injured players deterministically via `src/data_fetcher.py`: PPG/MPG, recent games missed (to tell new vs. baked-in absences), rest / 3-in-4 / 4-in-6 schedule density, and cross-book line spread.

### Agent 1 — The Medic (Injury & Rotation Valuator)
- **Purpose:** Fix the model's biggest blind spot — betting into teams with newly ruled-out stars that Vegas has already priced in.
- **Inputs:** Enriched ESPN injury report + recent games missed + optional late breaking beat news via Google Search grounding.
- **Structured JSON output:**
  - `home_injury_delta_pts` / `away_injury_delta_pts` (only *new/unpriced* absences not already reflected in the last 5 games)
  - `already_priced_in` (`bool` / summary of long-term absences baked into Holt EWMA)
  - `lineup_uncertainty` (`"LOW" | "MEDIUM" | "HIGH"`, e.g., star listed Questionable)
  - `medic_veto` (`bool`)
  - `reasoning` (concise 1–2 sentence justification)
- **Key integration:** Feed `home_injury_delta_pts - away_injury_delta_pts` back into Python to recompute `shrunk_edge`, `P(Cover)`, and `+EV%` before the final gate.

### Agent 2 — The Scout / Market Auditor (Optional — Phase 3)
- **Purpose:** Flag non-injury traps.
- **Checks:** Morning-vs-pre-tip line movement (requires a small JSON line cache), travel/altitude/B2B/3-in-4 fatigue, and motivational/tanking/rest spots.
- **Outputs:** Structured risk flags fed into the Risk Chair.

### Agent 3 — The Risk Chair (Final Gate)
- **Purpose:** Synthesize the injury-adjusted quant telemetry, Medic flags (and Scout flags once added), and `data/decision_basis.json` learned rules.
- **Output:** Binary `BET` (max 1U / Quarter-Kelly gated by `bankroll_manager.py`) or `VETO` (0U), with rule ID and short reasoning.
- *(Starting with **Medic → Python re-score → Risk Chair** captures ~85% of the value with minimal complexity.)*

### Optional Async Agent — Morning Post-Mortem Analyst
- Runs **only** on settled **losing** bets during the morning grading run.
- Classifies whether the miss looks like normal shooting variance vs. an unpriced rotation/injury event so `data/decision_basis.json` rules stay clean and high-signal.

---

## 3. Implementation Order & File Map

### Phase 1 — Un-Halt & Fix Live Audit
- `src/bankroll_manager.py` & `data/bankroll_state.json`: Fix `DRAWDOWN_HALT` deadlock (reset peak watermark to v3 era or add recovery tier / manual resume flag).
- `index.html` & `app.js`: Render a visible drawdown/halt status banner so silent stops can't happen again.
- `src/gemini_veto.py`: Verify `GEMINI_API_KEY` usage, improve error logging on fallback, tune timeout/retries.
- `update_model.py` & `.github/workflows/daily_courtvision.yml`: Add a run-mode flag (e.g., `grade` vs. `pretip`) so LLM audits only execute on the evening pre-tip run.

### Phase 2 — Medic Agent & Injury-Adjusted Re-Scoring
- `src/data_fetcher.py`: Enrich ESPN injury records with player PPG/MPG, games missed, and 3-in-4 / 4-in-6 schedule density.
- `src/gemini_veto.py` (or a new `src/agents/` module): Implement structured-output Medic + Risk Chair calls using `google-genai`.
- `src/quant_model.py`: Add helper to recompute `shrunk_edge`, `P(Cover)`, and `+EV%` after applying the Medic's net injury point delta.
- `update_model.py`: Wire Stage 0 (`raw_edge >= 2.5`) → Medic → Python re-score → Risk Chair → `place_simulated_wager()`.

### Phase 3 — Scout, Line-Move Cache & Post-Mortem Analyst
- Add a lightweight opening/morning-line JSON cache to measure line movement by tip-off.
- Add Agent 2 (Scout / Market Auditor) reading line movement and schedule/tanking context.
- Add optional Morning Post-Mortem Analyst running only on settled losses to keep `data/decision_basis.json` rules accurate.

---

## 4. AI Usage & Cost Guardrails

- **Estimated volume:** ~2–5 candidates/day × 2–3 short structured calls = **~10–15 calls/day** (**~300–450 calls/month**).
- **Estimated tokens:** ~1,500 input + ~400 output tokens per call = **~500k–700k input** and **~150k–200k output tokens/month**.
- **Pricing (Gemini API):**
  - **Free Tier** (`gemini-3.8-flash` / `gemini-3.5-flash-lite`): **\$0/month** (10–15 calls/day fits comfortably within free quotas; note Google Search grounding is **not** available on the Free Tier).
  - **Paid Tier** (`gemini-3.8-flash`): **\$0.75/1M input** & **\$3.75/1M output** through **2026-12-31**; **\$1.50/1M input** & **\$7.50/1M output** starting **2027-01-01**; plus **5,000 free Google Search grounding requests/month** → roughly **\$1–\$2/month total**.
- **Cost & quota guardrails:**
  - Always gate agents behind the Python quant pre-filter (never call LLMs on the full 10–15 game slate).
  - Run wagering agents only on the **pre-tip evening run** in GitHub Actions (not interactively in chat, and not on the morning grading run).
  - Enforce strict JSON schemas and `max_output_tokens` caps; avoid open-ended multi-turn agent loops.
