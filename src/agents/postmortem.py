"""
Agent 4 — Morning Post-Mortem Loss Analyst
Runs ONLY during the morning grading step and ONLY on settled LOSSES.
Classifies each miss using the ESPN final boxscore (shooting variance, DNPs,
turnovers, closing line value) for clean attribution in decision_basis.json.
"""

from src.agents.client import call_gemini_json

VALID_CAUSES = {
    "SHOOTING_VARIANCE",
    "UNPRICED_INJURY",
    "MARKET_STEAM_MISS",
    "SCHEDULE_FATIGUE",
    "MODEL_MISS",
}


def _fallback_postmortem(settled_bet, actual_home_margin, boxscore_ctx, errors):
    clv = settled_bet.get("clv_points")
    proj_spread = float(settled_bet.get("model_projected_spread", 0.0) or 0.0)
    residual = actual_home_margin - (-proj_spread)
    if clv is not None and float(clv) <= -1.5:
        cause = "MARKET_STEAM_MISS"
        factor = f"Beat/miss vs close: CLV {float(clv):+.1f} pts suggests market moved against pick."
    elif boxscore_ctx and boxscore_ctx.get("three_pt_gap") is not None and abs(float(boxscore_ctx["three_pt_gap"])) >= 15.0:
        cause = "SHOOTING_VARIANCE"
        factor = f"Extreme 3P% differential ({boxscore_ctx['three_pt_gap']:+.0f}%) drove boxscore swing."
    else:
        cause = "MODEL_MISS"
        factor = f"Observed residual {residual:+.1f} pts vs model projection."
    return {
        "primary_cause": cause,
        "key_factor": factor,
        "actionable_takeaway": "Log attribution for rolling multi-game sample review.",
        "should_adjust_rules": False,
        "model_used": "deterministic_fallback",
        "latency_ms": 0,
        "errors": errors,
    }


def run_loss_postmortem_agent(settled_bet, actual_home_margin, final_score_str, boxscore_ctx=None):
    """
    Executes Agent 4 on a settled losing wager. Returns structured attribution dict.
    """
    boxscore_ctx = boxscore_ctx or {}
    proj_spread = float(settled_bet.get("model_projected_spread", 0.0) or 0.0)
    pred_home_margin = round(-proj_spread, 1)
    residual = round(actual_home_margin - pred_home_margin, 1)

    teams_bs = boxscore_ctx.get("teams", {})
    bs_lines = []
    for tname, st in teams_bs.items():
        bs_lines.append(
            f"- {tname}: FG {st.get('fg_pct', '?')}%, 3P {st.get('three_pt_pct', '?')}%, "
            f"FT {st.get('ft_pct', '?')}%, TOV {st.get('turnovers', '?')}, REB {st.get('rebounds', '?')}, "
            f"DNPs={st.get('dnps', [])[:5]}"
        )
    bs_text = "\n".join(bs_lines) if bs_lines else "Boxscore unavailable."

    prompt = f"""
You are the **Morning Post-Mortem Analyst** for CourtVision.
Analyze this single **LOST** NBA spread wager and classify the primary cause objectively (avoid overreacting to normal shooting noise).

Settled Loss:
- Matchup: {settled_bet.get('matchup')}
- Pick: {settled_bet.get('selection')} ({settled_bet.get('line'):+g}) at {settled_bet.get('odds', -110)}
- Closing Line: {settled_bet.get('closing_line', 'N/A')} | CLV: {settled_bet.get('clv_points', 'N/A')} pts (positive CLV = beat close; negative CLV = missed close / line moved against pick)
- Final Score: {final_score_str} (Observed Home Margin: {actual_home_margin:+g})
- Model Predicted Home Margin: {pred_home_margin:+g} | Residual (obs - pred): {residual:+g} pts
- Pre-Game Reasoning: {settled_bet.get('gemini_reasoning', 'N/A')}

Boxscore Summary:
{bs_text}

Choose `primary_cause` strictly from:
- `SHOOTING_VARIANCE` (large 3P%/FT% outlier drove the miss)
- `UNPRICED_INJURY` (key DNP/in-game exit distorted lineup strength)
- `MARKET_STEAM_MISS` (negative CLV / line moved sharply against us before tip)
- `SCHEDULE_FATIGUE` (visible dead-legs/collapse on B2B/3-in-4)
- `MODEL_MISS` (clean game, team ratings simply missed)

Return ONLY valid JSON:
{{
  "primary_cause": "SHOOTING_VARIANCE" | "UNPRICED_INJURY" | "MARKET_STEAM_MISS" | "SCHEDULE_FATIGUE" | "MODEL_MISS",
  "key_factor": "<1 concise sentence citing specific stat/DNP/CLV>",
  "actionable_takeaway": "<1 concise sentence>",
  "should_adjust_rules": <true | false>
}}
"""

    parsed, meta = call_gemini_json(prompt, max_output_tokens=300, temperature=0.1, role="postmortem")
    if parsed is None:
        return _fallback_postmortem(settled_bet, actual_home_margin, boxscore_ctx, meta.get("errors", []))

    cause = str(parsed.get("primary_cause", "MODEL_MISS")).upper()
    if cause not in VALID_CAUSES:
        cause = "MODEL_MISS"

    return {
        "primary_cause": cause,
        "key_factor": str(parsed.get("key_factor", "")).strip(),
        "actionable_takeaway": str(parsed.get("actionable_takeaway", "")).strip(),
        "should_adjust_rules": bool(parsed.get("should_adjust_rules", False)),
        "model_used": meta["model_used"],
        "latency_ms": meta["latency_ms"],
        "errors": meta["errors"],
    }
