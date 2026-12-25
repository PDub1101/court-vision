"""
CourtVision Multi-Agent Orchestrator
Executes the lean short-circuiting pre-tip audit funnel:
  Stage 1:   The Medic (Injury & Rotation Valuator)
  Stage 1.5: Deterministic Python Re-Score & Gate (clamped, damped 0.5x)
  Stage 2:   The Scout (Line Movement & Schedule Fatigue Auditor)
  Stage 3:   The Risk Chair (Final Binary BET / VETO Adjudicator)
Returns a backwards-compatible verdict dict enriched with `agent_trace` and `adjusted_candidate`.
"""

from src.quant_model import apply_medic_injury_adjustment, load_decision_basis
from src.agents.medic import run_medic_agent
from src.agents.scout import run_scout_agent
from src.agents.chair import run_risk_chair_agent


def _pick_summary_model(models_used):
    live = [m for m in models_used if m and m != "deterministic_fallback"]
    return live[-1] if live else "deterministic_fallback"


def run_multi_agent_audit(
    candidate,
    enriched_injury_ctx,
    market_ctx=None,
    schedule_ctx=None,
    basis=None,
    injury_damping=0.5,
):
    """
    Runs the full multi-agent funnel on a Stage-0 candidate matchup.
    """
    if basis is None:
        basis = load_decision_basis()
    learned_rules = basis.get("learned_rules", [])
    schedule_ctx = schedule_ctx or candidate.get("schedule_context") or {}
    market_ctx = market_ctx or {}

    stages_run = []
    models_used = []
    total_latency_ms = 0
    total_calls = 0

    # --- STAGE 1: THE MEDIC ---
    medic_out = run_medic_agent(candidate, enriched_injury_ctx)
    stages_run.append("medic")
    total_calls += 1
    total_latency_ms += int(medic_out.get("latency_ms", 0) or 0)
    models_used.append(medic_out.get("model_used"))

    # --- STAGE 1.5: DETERMINISTIC PYTHON RE-SCORE & SHORT-CIRCUIT GATE ---
    adjusted_candidate, rescore = apply_medic_injury_adjustment(
        candidate, medic_out, damping=injury_damping, basis=basis
    )
    stages_run.append("python_rescore")

    side = adjusted_candidate.get("recommended_side", "Candidate")

    if not rescore["passes_gate"]:
        reasons_str = "; ".join(rescore["gate_reasons"])
        rule_id = "RULE-INJURY-001" if medic_out.get("medic_veto") or rescore["uncertainty_level"] == "HIGH" else "NONE"
        trace = {
            "stages_run": stages_run,
            "short_circuited_at": "medic_rescore",
            "total_calls": total_calls,
            "total_latency_ms": total_latency_ms,
            "medic": {
                "home_delta_pts": medic_out["home_unpriced_injury_pts"],
                "away_delta_pts": medic_out["away_unpriced_injury_pts"],
                "uncertainty_level": medic_out["uncertainty_level"],
                "medic_veto": medic_out["medic_veto"],
                "key_questionable": medic_out["key_questionable"],
                "summary": medic_out["summary"],
                "model_used": medic_out["model_used"],
            },
            "rescore": rescore,
            "scout": None,
            "chair": None,
        }
        print(
            f"[Orchestrator] SHORT-CIRCUIT VETO at Stage 1.5 for {side} "
            f"(model={medic_out['model_used']}, reasons={reasons_str})"
        )
        return {
            "verdict": "VETO",
            "confidence": 65 if medic_out.get("medic_veto") else 55,
            "recommended_units": 0,
            "triggered_rule_id": rule_id,
            "model_used": _pick_summary_model(models_used),
            "reasoning": f"Medic/Re-Score VETO for {side}: {reasons_str}. {medic_out['summary']}",
            "agent_trace": trace,
            "adjusted_candidate": adjusted_candidate,
        }

    # --- STAGE 2: THE SCOUT ---
    scout_out = run_scout_agent(
        adjusted_candidate,
        rescore,
        market_ctx=market_ctx,
        schedule_ctx=schedule_ctx,
        learned_rules=learned_rules,
    )
    stages_run.append("scout")
    total_calls += 1
    total_latency_ms += int(scout_out.get("latency_ms", 0) or 0)
    models_used.append(scout_out.get("model_used"))

    if scout_out.get("scout_veto"):
        triggered = [r for r in (scout_out.get("triggered_rule_ids") or []) if r != "NONE"]
        rule_id = triggered[0] if triggered else ("RULE-STEAM-GUARD" if scout_out.get("steam_against_pick") else "RULE-REST-003")
        trace = {
            "stages_run": stages_run,
            "short_circuited_at": "scout",
            "total_calls": total_calls,
            "total_latency_ms": total_latency_ms,
            "medic": {
                "home_delta_pts": medic_out["home_unpriced_injury_pts"],
                "away_delta_pts": medic_out["away_unpriced_injury_pts"],
                "uncertainty_level": medic_out["uncertainty_level"],
                "medic_veto": medic_out["medic_veto"],
                "key_questionable": medic_out["key_questionable"],
                "summary": medic_out["summary"],
                "model_used": medic_out["model_used"],
            },
            "rescore": rescore,
            "scout": {
                "steam_against_pick": scout_out["steam_against_pick"],
                "pick_line_move_pts": market_ctx.get("pick_line_move_pts", 0.0),
                "has_opening_snapshot": market_ctx.get("has_opening_snapshot", False),
                "fatigue_risk": scout_out["fatigue_risk"],
                "triggered_rule_ids": scout_out["triggered_rule_ids"],
                "scout_veto": scout_out["scout_veto"],
                "summary": scout_out["summary"],
                "model_used": scout_out["model_used"],
            },
            "chair": None,
        }
        print(
            f"[Orchestrator] SHORT-CIRCUIT VETO at Stage 2 (Scout) for {side} "
            f"(rule={rule_id}, steam={scout_out['steam_against_pick']}, fatigue={scout_out['fatigue_risk']})"
        )
        return {
            "verdict": "VETO",
            "confidence": 68,
            "recommended_units": 0,
            "triggered_rule_id": rule_id,
            "model_used": _pick_summary_model(models_used),
            "reasoning": f"Scout VETO ({rule_id}) for {side}: {scout_out['summary']}",
            "agent_trace": trace,
            "adjusted_candidate": adjusted_candidate,
        }

    # --- STAGE 3: THE RISK CHAIR ---
    chair_out = run_risk_chair_agent(
        adjusted_candidate,
        rescore,
        medic_out,
        scout_out,
        learned_rules=learned_rules,
    )
    stages_run.append("chair")
    total_calls += 1
    total_latency_ms += int(chair_out.get("latency_ms", 0) or 0)
    models_used.append(chair_out.get("model_used"))

    verdict = chair_out["verdict"]
    trace = {
        "stages_run": stages_run,
        "short_circuited_at": None,
        "total_calls": total_calls,
        "total_latency_ms": total_latency_ms,
        "medic": {
            "home_delta_pts": medic_out["home_unpriced_injury_pts"],
            "away_delta_pts": medic_out["away_unpriced_injury_pts"],
            "uncertainty_level": medic_out["uncertainty_level"],
            "medic_veto": medic_out["medic_veto"],
            "key_questionable": medic_out["key_questionable"],
            "summary": medic_out["summary"],
            "model_used": medic_out["model_used"],
        },
        "rescore": rescore,
        "scout": {
            "steam_against_pick": scout_out["steam_against_pick"],
            "pick_line_move_pts": market_ctx.get("pick_line_move_pts", 0.0),
            "has_opening_snapshot": market_ctx.get("has_opening_snapshot", False),
            "fatigue_risk": scout_out["fatigue_risk"],
            "triggered_rule_ids": scout_out["triggered_rule_ids"],
            "scout_veto": scout_out["scout_veto"],
            "summary": scout_out["summary"],
            "model_used": scout_out["model_used"],
        },
        "chair": {
            "verdict": verdict,
            "confidence": chair_out["confidence"],
            "triggered_rule_id": chair_out["triggered_rule_id"],
            "reasoning": chair_out["reasoning"],
            "model_used": chair_out["model_used"],
        },
    }

    print(
        f"[Orchestrator] FINAL {verdict} ({chair_out['confidence']}/100) for {side} "
        f"| calls={total_calls} | latency={total_latency_ms}ms | P(Cover) {rescore['cover_prob_before']}%->{rescore['cover_prob_after']}%"
    )
    return {
        "verdict": verdict,
        "confidence": chair_out["confidence"],
        "recommended_units": chair_out["recommended_units"],
        "triggered_rule_id": chair_out["triggered_rule_id"],
        "model_used": _pick_summary_model(models_used),
        "reasoning": chair_out["reasoning"],
        "agent_trace": trace,
        "adjusted_candidate": adjusted_candidate,
    }
