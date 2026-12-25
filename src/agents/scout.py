"""
Agent 2 — The Scout (Market & Situational Auditor)
Audits non-injury traps that survived The Medic and Stage 1.5 re-score:
morning-to-pre-tip line movement (sharp steam), cross-book dispersion,
B2B / 3-in-4 / 4-in-6 schedule density, road trips, and learned rules.
"""

from src.agents.client import call_gemini_json


def _fallback_scout(candidate, rescore, market_ctx, schedule_ctx, errors):
    direction = candidate.get("edge_direction") or candidate.get("candidate_direction") or "HOME"
    side = candidate.get("recommended_side") or candidate.get("candidate_side") or "Candidate"
    pick_move = float((market_ctx or {}).get("pick_line_move_pts", 0.0) or 0.0)
    has_snap = bool((market_ctx or {}).get("has_opening_snapshot", False))
    cover_prob = float((rescore or {}).get("cover_prob_after", candidate.get("isye_4031", {}).get("cover_prob_pct", 54.0)))

    side_sched = (schedule_ctx or {}).get("home" if direction == "HOME" else "away", {})
    rest_diff = float((schedule_ctx or {}).get("rest_diff", 0.0) or 0.0)
    is_b2b = bool(side_sched.get("is_b2b", False))
    is_3_in_4 = bool(side_sched.get("is_3_in_4", False))
    is_4_in_6 = bool(side_sched.get("is_4_in_6", False))

    steam_against = has_snap and pick_move <= -2.0
    triggered = []
    fatigue_risk = "LOW"
    scout_veto = False
    reasons = []

    if steam_against:
        scout_veto = True
        triggered.append("RULE-STEAM-GUARD")
        reasons.append(f"Line moved {pick_move:+.1f} pts against {side} since morning snapshot.")

    if direction == "AWAY" and (is_b2b or (is_3_in_4 and rest_diff > 0)) and cover_prob < 57.5:
        fatigue_risk = "HIGH"
        scout_veto = True
        triggered.append("RULE-REST-003")
        reasons.append(f"{side} faces away rest/fatigue disadvantage (B2B={is_b2b}, 3-in-4={is_3_in_4}) with {cover_prob}% P(Cover).")
    elif is_b2b or is_3_in_4 or is_4_in_6:
        fatigue_risk = "MEDIUM"
        reasons.append(f"Elevated schedule density on {side} (B2B={is_b2b}, 3-in-4={is_3_in_4}, 4-in-6={is_4_in_6}).")

    summary = " ".join(reasons) if reasons else f"Deterministic Scout check: no sharp reverse steam or severe fatigue trap on {side}."

    return {
        "steam_against_pick": steam_against,
        "fatigue_risk": fatigue_risk,
        "triggered_rule_ids": triggered or ["NONE"],
        "scout_veto": scout_veto,
        "summary": summary,
        "model_used": "deterministic_fallback",
        "latency_ms": 0,
        "prompt_tokens": 0,
        "output_tokens": 0,
        "errors": errors,
    }


def run_scout_agent(candidate, rescore, market_ctx=None, schedule_ctx=None, learned_rules=None):
    """
    Executes Agent 2 (The Scout) on a candidate that cleared The Medic & Stage 1.5 re-score.
    """
    market_ctx = market_ctx or {}
    schedule_ctx = schedule_ctx or candidate.get("schedule_context") or {}
    learned_rules = learned_rules or []

    direction = candidate.get("edge_direction") or candidate.get("candidate_direction") or "HOME"
    side = candidate.get("recommended_side") or candidate.get("candidate_side") or "Candidate"
    spread = candidate.get("target_spread", candidate.get("candidate_spread", 0.0))

    home_s = schedule_ctx.get("home", {})
    away_s = schedule_ctx.get("away", {})
    rest_diff = schedule_ctx.get("rest_diff", 0.0)
    has_snap = bool(market_ctx.get("has_opening_snapshot", False))
    pick_move = float(market_ctx.get("pick_line_move_pts", 0.0) or 0.0)
    cross_range = float(market_ctx.get("cross_book_spread_range", 0.0) or 0.0)

    rules_text = "\n".join(
        [f"- [{r['rule_id']} | {r['category']}]: {r['rule_statement']}" for r in learned_rules]
    ) or "None."

    snap_text = (
        f"Morning Open Home: {market_ctx.get('opening_home_spread'):+g} -> Current Home: {market_ctx.get('current_home_spread'):+g} "
        f"(Move for our pick {side}: {pick_move:+.1f} pts; negative = sharp move AGAINST our pick)"
        if has_snap and market_ctx.get("opening_home_spread") is not None
        else "No morning opening snapshot recorded yet (first run of day)."
    )

    prompt = f"""
You are **The Scout**, the Market & Situational Auditor for CourtVision.
The Medic already cleared the injury report and Python re-scored the spread. Your job is to detect **non-injury market & schedule traps** (sharp steam against our pick, extreme fatigue, or active rule violations).

Candidate Pick (Post-Medic Re-Score):
- Game: {candidate['away_team']} @ {candidate['home_team']}
- Pick: {side} ({spread:+g}) [{direction}]
- Re-Scored Edge: +{rescore.get('edge_after')} pts | P(Cover): {rescore.get('cover_prob_after')}% | EV: {rescore.get('ev_after'):+.2f}%

Market Movement & Cross-Book Telemetry:
- {snap_text}
- Cross-book spread range: {cross_range:.1f} pts

Schedule Density:
- Away ({candidate['away_team']}): rest={away_s.get('rest_days', '?')}d, B2B={away_s.get('is_b2b', False)}, 3-in-4={away_s.get('is_3_in_4', False)}, 4-in-6={away_s.get('is_4_in_6', False)}, road_trip_game={away_s.get('road_trip_games', 0)}
- Home ({candidate['home_team']}): rest={home_s.get('rest_days', '?')}d, B2B={home_s.get('is_b2b', False)}, 3-in-4={home_s.get('is_3_in_4', False)}, 4-in-6={home_s.get('is_4_in_6', False)}
- Rest diff (Home - Away): {rest_diff:+g} days

Active Structural Rules:
{rules_text}

Instructions:
1. Flag `steam_against_pick = true` if the line moved `>= 1.5` pts against {side} since the morning snapshot.
2. Assess `fatigue_risk` (`LOW`, `MEDIUM`, or `HIGH`) for {side}.
3. Set `scout_veto = true` ONLY if there is clear sharp steam against the pick (`<= -2.0` pts) OR severe road fatigue (RULE-REST-003) with marginal edge. Do NOT veto healthy plays unnecessarily.

Return ONLY valid JSON:
{{
  "steam_against_pick": <true | false>,
  "fatigue_risk": "LOW" | "MEDIUM" | "HIGH",
  "triggered_rule_ids": ["<RULE-ID or NONE>"],
  "scout_veto": <true | false>,
  "summary": "<Concise 2-sentence market & schedule assessment>"
}}
"""

    parsed, meta = call_gemini_json(prompt, max_output_tokens=360, temperature=0.1, role="scout")
    if parsed is None:
        return _fallback_scout(candidate, rescore, market_ctx, schedule_ctx, meta.get("errors", []))

    fatigue = str(parsed.get("fatigue_risk", "LOW")).upper()
    if fatigue not in ("LOW", "MEDIUM", "HIGH"):
        fatigue = "LOW"

    triggered = parsed.get("triggered_rule_ids") or ["NONE"]
    if not isinstance(triggered, list):
        triggered = [str(triggered)]
    triggered = [str(x).strip() for x in triggered if str(x).strip()] or ["NONE"]

    steam_against = bool(parsed.get("steam_against_pick", False))
    scout_veto = bool(parsed.get("scout_veto", False))

    # Hard Python guardrail: severe reverse line movement (>= 2.0 pts against pick)
    if has_snap and pick_move <= -2.0:
        steam_against = True
        scout_veto = True
        if "RULE-STEAM-GUARD" not in triggered:
            triggered = [r for r in triggered if r != "NONE"] + ["RULE-STEAM-GUARD"]

    # Hard Python guardrail for RULE-REST-003
    side_sched = home_s if direction == "HOME" else away_s
    cover_prob = float((rescore or {}).get("cover_prob_after", 54.0))
    if direction == "AWAY" and side_sched.get("is_b2b") and float(rest_diff or 0.0) > 0 and cover_prob < 56.5:
        fatigue = "HIGH"
        scout_veto = True
        if "RULE-REST-003" not in triggered:
            triggered = [r for r in triggered if r != "NONE"] + ["RULE-REST-003"]

    return {
        "steam_against_pick": steam_against,
        "fatigue_risk": fatigue,
        "triggered_rule_ids": triggered,
        "scout_veto": scout_veto,
        "summary": str(parsed.get("summary", "")).strip() or "Market and schedule checks cleared.",
        "model_used": meta["model_used"],
        "latency_ms": meta["latency_ms"],
        "prompt_tokens": meta["prompt_tokens"],
        "output_tokens": meta["output_tokens"],
        "errors": meta["errors"],
    }
