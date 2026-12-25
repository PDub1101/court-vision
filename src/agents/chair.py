"""
Agent 3 — The Risk Chair (Final Adjudicator)
Synthesizes post-Medic re-scored quant math, The Medic's injury brief,
The Scout's market/fatigue audit, and persistent learned rules into a binary
BET (1U max, sized by bankroll_manager.py) or VETO (0U) verdict.
"""

from src.agents.client import call_gemini_json


def _fallback_chair(adjusted_candidate, rescore, medic_out, scout_out, errors):
    side = adjusted_candidate.get("recommended_side", "Candidate")
    cover_prob = float(rescore.get("cover_prob_after", 50.0))
    ev_pct = float(rescore.get("ev_after", 0.0))
    passes = bool(rescore.get("passes_gate", False)) and not scout_out.get("scout_veto", False)
    verdict = "BET" if passes else "VETO"
    conf = max(40, min(88, int(round(55 + (cover_prob - 50.0) * 3.0))))
    if rescore.get("uncertainty_level") == "MEDIUM":
        conf = max(40, conf - 6)
    triggered = [r for r in (scout_out.get("triggered_rule_ids") or []) if r != "NONE"]
    return {
        "verdict": verdict,
        "confidence": conf,
        "recommended_units": 1 if verdict == "BET" else 0,
        "triggered_rule_id": triggered[0] if triggered else "NONE",
        "reasoning": (
            f"Risk Chair deterministic decision for {side}: post-Medic P(Cover)={cover_prob}% "
            f"(EV={ev_pct:+.2f}%, uncertainty={rescore.get('uncertainty_level')}, fatigue={scout_out.get('fatigue_risk')}). "
            f"{'Approved for Quarter-Kelly sizing.' if verdict == 'BET' else 'Vetoed on combined risk gates.'}"
        ),
        "model_used": "deterministic_fallback",
        "latency_ms": 0,
        "prompt_tokens": 0,
        "output_tokens": 0,
        "errors": errors,
    }


def run_risk_chair_agent(adjusted_candidate, rescore, medic_out, scout_out, learned_rules=None):
    """
    Executes Agent 3 (The Risk Chair) after both The Medic and The Scout cleared.
    """
    learned_rules = learned_rules or []
    side = adjusted_candidate.get("recommended_side", "Candidate")
    spread = adjusted_candidate.get("target_spread", 0.0)
    odds = adjusted_candidate.get("target_odds", -110)

    rules_text = "\n".join(
        [f"- [{r['rule_id']} | {r['category']}]: {r['rule_statement']}" for r in learned_rules]
    ) or "None."

    prompt = f"""
You are **The Risk Chair**, the final adjudicator for CourtVision's multi-agent betting desk.
Both The Medic and The Scout have already reviewed this candidate and did NOT trigger a hard veto. Your job is to issue the final binary call: `"BET"` (strictly 1 unit; bankroll manager sizes via Quarter-Kelly) or `"VETO"` (0 units) by weighing all evidence holistically.

Final Post-Medic Quantitative Telemetry:
- Game: {adjusted_candidate['away_team']} @ {adjusted_candidate['home_team']}
- Candidate: {side} ({spread:+g}) at {odds}
- Raw Edge -> Adjusted Edge: +{rescore.get('edge_before')} pts -> +{rescore.get('edge_after')} pts (Medic applied delta: {rescore.get('applied_home_delta'):+.2f} home pts)
- Raw P(Cover) -> Adjusted P(Cover): {rescore.get('cover_prob_before')}% -> {rescore.get('cover_prob_after')}% (vs {adjusted_candidate.get('isye_4031', {}).get('breakeven_prob_pct', 52.4)}% breakeven)
- Raw EV -> Adjusted EV: {rescore.get('ev_before'):+.2f}% -> {rescore.get('ev_after'):+.2f}%
- SE_pred: {rescore.get('se_pred_before')} -> {rescore.get('se_pred_after')} pts

Specialist Reports:
- **The Medic** (uncertainty={medic_out.get('uncertainty_level')}): {medic_out.get('summary')}
- **The Scout** (steam_against={scout_out.get('steam_against_pick')}, fatigue={scout_out.get('fatigue_risk')}): {scout_out.get('summary')}

Active Structural Rules:
{rules_text}

Decision Guideline:
- Approve `"BET"` if the post-Medic re-scored edge remains positive-EV and no compounding yellow flags (e.g., MEDIUM lineup uncertainty + MEDIUM fatigue + negative steam) undermine the thesis.
- Return `"VETO"` if compounding cautions erode confidence in the calibrated edge.

Return ONLY valid JSON:
{{
  "verdict": "BET" | "VETO",
  "confidence": <integer 1-100>,
  "recommended_units": <0 | 1>,
  "triggered_rule_id": "<RULE-ID or NONE>",
  "reasoning": "<Concise 2-sentence synthesis citing Medic, Scout, and post-Medic P(Cover)>"
}}
"""

    parsed, meta = call_gemini_json(prompt, max_output_tokens=360, temperature=0.15, role="chair")
    if parsed is None:
        return _fallback_chair(adjusted_candidate, rescore, medic_out, scout_out, meta.get("errors", []))

    verdict = "BET" if str(parsed.get("verdict", "")).upper() == "BET" else "VETO"
    try:
        conf = max(1, min(100, int(parsed.get("confidence", 70))))
    except (TypeError, ValueError):
        conf = 70

    return {
        "verdict": verdict,
        "confidence": conf,
        "recommended_units": 1 if verdict == "BET" else 0,
        "triggered_rule_id": str(parsed.get("triggered_rule_id", "NONE")).strip() or "NONE",
        "reasoning": str(parsed.get("reasoning", "")).strip() or f"Risk Chair verdict: {verdict}.",
        "model_used": meta["model_used"],
        "latency_ms": meta["latency_ms"],
        "prompt_tokens": meta["prompt_tokens"],
        "output_tokens": meta["output_tokens"],
        "errors": meta["errors"],
    }
