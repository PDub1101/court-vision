"""
CourtVision Gemini Multi-Agent Context Veto & Self-Learning Decision Basis Engine
1. Pre-Game Audit: Delegates to the lean multi-agent orchestrator
   (The Medic -> Python Re-Score -> The Scout -> The Risk Chair).
2. Morning Post-Mortem: Analyzes forecast residuals (e_t = y_t - y_hat_t), updates the
   ISyE 4031 CFE/MAD Tracking Signal, and runs the Loss Post-Mortem Analyst on settled LOSSES.
"""

import os
import json
import math
from datetime import datetime, timezone
from dotenv import load_dotenv

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "")
DECISION_BASIS_PATH = os.path.join(os.path.dirname(__file__), "..", "data", "decision_basis.json")

# Legacy reference kept for backwards compatibility
GEMINI_MODEL_CHAIN = [
    {"model": "gemini-3.5-flash-lite", "timeout_ms": 15000, "attempts": 3, "initial_delay": 1.0, "thinking_level": None},
    {"model": "gemini-3.1-flash-lite", "timeout_ms": 15000, "attempts": 2, "initial_delay": 1.0, "thinking_level": None},
    {"model": "gemini-3.8-flash", "timeout_ms": 20000, "attempts": 1, "initial_delay": None, "thinking_level": "LOW"},
]


def load_decision_basis():
    if os.path.exists(DECISION_BASIS_PATH):
        with open(DECISION_BASIS_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def save_decision_basis(basis):
    basis["last_updated"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    with open(DECISION_BASIS_PATH, "w", encoding="utf-8") as f:
        json.dump(basis, f, indent=2)


def audit_with_gemini(candidate, injury_context="", market_context=None, schedule_context=None):
    """
    Submits a Stage-0 candidate matchup to the multi-agent audit funnel:
      The Medic -> Stage 1.5 Python Re-Score -> The Scout -> The Risk Chair.
    Returns a backwards-compatible verdict dict enriched with `agent_trace` and `adjusted_candidate`.
    """
    from src.agents.orchestrator import run_multi_agent_audit

    basis = load_decision_basis()
    return run_multi_agent_audit(
        candidate=candidate,
        enriched_injury_ctx=injury_context,
        market_ctx=market_context,
        schedule_ctx=schedule_context,
        basis=basis,
    )


def fallback_context_check(candidate, learned_rules, injury_meta=None):
    """
    ISyE 4031 + Live Injury Guard + Fatigue Veto deterministic evaluator.
    Strictly binary BET (1 Unit) or VETO (0 Units); never scales to 2U.
    """
    isye = candidate.get("isye_4031", {})
    cover_prob = isye.get("cover_prob_pct", 54.0)
    ev_pct = isye.get("ev_pct", 0.0)
    rest_diff = isye.get("rest_diff", 0.0)
    side = candidate.get("recommended_side", "Candidate")
    direction = candidate.get("edge_direction", "AWAY")
    injury_meta = injury_meta or {}

    # P0 Injury Guardrail: Veto if recommended side has >= 3 confirmed Out/Doubtful players
    # and at least 2 more absences than the opponent
    side_out = injury_meta.get("home_out_count", 0) if direction == "HOME" else injury_meta.get("away_out_count", 0)
    opp_out = injury_meta.get("away_out_count", 0) if direction == "HOME" else injury_meta.get("home_out_count", 0)
    if side_out >= 3 and (side_out - opp_out) >= 2:
        return {
            "verdict": "VETO",
            "confidence": 55,
            "recommended_units": 0,
            "triggered_rule_id": "RULE-INJURY-001",
            "model_used": "deterministic_fallback",
            "reasoning": (
                f"VETOED by Live Injury Guard: {side} has {side_out} Out/Doubtful players "
                f"(vs {opp_out} for opponent). Trailing rating likely overstates depleted roster."
            )
        }

    # Check if road pick on compressed rest triggers RULE-REST-003
    if direction == "AWAY" and rest_diff > 0 and cover_prob < 56.0:
        return {
            "verdict": "VETO",
            "confidence": 62,
            "recommended_units": 0,
            "triggered_rule_id": "RULE-REST-003",
            "model_used": "deterministic_fallback",
            "reasoning": (
                f"VETOED by RULE-REST-003: {side} is an away team at a rest disadvantage "
                f"({rest_diff:+g}d vs home) with marginal calibrated cover probability ({cover_prob}%)."
            )
        }

    confidence = max(40, min(90, int(round(55 + (cover_prob - 50.0) * 3.0))))

    if cover_prob >= 53.0 and ev_pct > 0.0:
        return {
            "verdict": "BET",
            "confidence": confidence,
            "recommended_units": 1,
            "triggered_rule_id": "NONE",
            "model_used": "deterministic_fallback",
            "reasoning": (
                f"Calibrated Student-t cover probability of {cover_prob}% (+{ev_pct}% shrunk EV vs "
                f"{isye.get('breakeven_prob_pct', 52.4)}% breakeven, SE_pred={isye.get('se_pred')}) passes injury & fatigue audit for {side}."
            )
        }
    else:
        return {
            "verdict": "VETO",
            "confidence": confidence,
            "recommended_units": 0,
            "triggered_rule_id": "NONE",
            "model_used": "deterministic_fallback",
            "reasoning": (
                f"Vetoed: Calibrated cover probability ({cover_prob}%) or EV ({ev_pct}%) falls below +EV threshold."
            )
        }


def update_decision_basis_post_mortem(settled_bet, actual_home_margin, final_score_str, boxscore_ctx=None):
    """
    ISyE 4031 Morning Post-Mortem:
    1. Computes forecast residual e_t = actual_home_margin - predicted_home_margin.
    2. Updates Cumulative Forecast Error (CFE), MAD, RMSE, and Tracking Signal (TS = CFE / MAD).
    3. Runs Agent 4 (Loss Post-Mortem Analyst) ONLY on settled LOST bets for loss attribution.
    """
    basis = load_decision_basis()
    if not basis:
        return

    diag = basis.get("diagnostics", {})
    history = diag.get("residual_history", [])
    s_res = basis.get("model_metadata", {}).get("residual_se_s", 10.42)

    # Model projected home spread was stored; expected_home_margin = -model_projected_spread
    proj_spread = settled_bet.get("model_projected_spread", 0.0)
    pred_home_margin = round(-proj_spread, 2)
    se_pred = settled_bet.get("se_pred", 10.46)
    se_mean = settled_bet.get("se_mean", 0.98)

    residual_e = round(actual_home_margin - pred_home_margin, 2)
    studentized_r = round(residual_e / se_pred, 2)

    abs_e = abs(residual_e)
    captured_50 = abs_e <= (0.6745 * se_pred)
    captured_80 = abs_e <= (1.2816 * se_pred)
    captured_95 = abs_e <= (1.9600 * se_pred)

    entry_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    entry_bet_id = settled_bet.get("bet_id", "")
    entry_matchup = settled_bet.get("matchup", "")

    # Dedupe guard: never double-count the same bet_id or same (date, matchup) residual in CFE/TS
    for existing in history:
        if entry_bet_id and existing.get("bet_id") == entry_bet_id:
            print(f"[CourtVision Post-Mortem] Skipping duplicate residual for bet_id={entry_bet_id}.")
            return
        if existing.get("date") == entry_date and existing.get("matchup") == entry_matchup:
            print(f"[CourtVision Post-Mortem] Skipping duplicate residual for {entry_matchup} ({entry_date}).")
            return

    new_diag_entry = {
        "bet_id": entry_bet_id,
        "date": entry_date,
        "matchup": entry_matchup,
        "predicted_home_margin": pred_home_margin,
        "observed_home_margin": actual_home_margin,
        "residual_e": residual_e,
        "studentized_r": studentized_r,
        "se_pred": se_pred,
        "se_mean": se_mean,
        "captured_50": captured_50,
        "captured_80": captured_80,
        "captured_95": captured_95
    }

    if str(settled_bet.get("result", "")).upper() == "LOST":
        try:
            from src.agents.postmortem import run_loss_postmortem_agent
            attribution = run_loss_postmortem_agent(
                settled_bet, actual_home_margin, final_score_str, boxscore_ctx=boxscore_ctx
            )
            new_diag_entry["loss_attribution"] = attribution
            print(
                f"[CourtVision Post-Mortem] Loss attribution ({attribution.get('model_used')}): "
                f"{attribution.get('primary_cause')} — {attribution.get('key_factor')}"
            )
        except Exception as e:
            print(f"[CourtVision Post-Mortem] Loss analyst warning: {e}")

    history.append(new_diag_entry)

    # Recompute CFE, MAD, RMSE, and Tracking Signal
    n = len(history)
    cfe = round(sum(item["residual_e"] for item in history), 2)
    mad = round(sum(abs(item["residual_e"]) for item in history) / n, 2)
    rmse = round(math.sqrt(sum(item["residual_e"] ** 2 for item in history) / n), 2)
    tracking_signal = round(cfe / mad, 2) if mad > 0 else 0.0

    diag["residual_history"] = history
    diag["cfe"] = cfe
    diag["mad"] = mad
    diag["out_of_sample_rmse"] = rmse
    diag["tracking_signal"] = tracking_signal
    diag["interval_coverage_50_pct"] = round(sum(1 for x in history if x["captured_50"]) / n * 100.0, 1)
    diag["interval_coverage_80_pct"] = round(sum(1 for x in history if x["captured_80"]) / n * 100.0, 1)
    diag["interval_coverage_95_pct"] = round(sum(1 for x in history if x["captured_95"]) / n * 100.0, 1)

    limit = diag.get("tracking_signal_limit", 3.75)
    if abs(tracking_signal) > limit:
        # Flag retrain needed on the full slate rather than mutating beta[0] on selected bets
        diag["status"] = "RETRAIN_ALERT (Tracking Signal Exceeded)"
    else:
        diag["status"] = "IN_CONTROL (Unbiased)"

    save_decision_basis(basis)
    print(f"[CourtVision Post-Mortem] Updated ISyE 4031 Diagnostics: CFE={cfe}, MAD={mad}, TS={tracking_signal}")
