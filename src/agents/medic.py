"""
Agent 1 — The Medic (Injury & Rotation Valuator)
Separates new/unpriced star absences and Questionable/Day-To-Day traps
from long-term injuries already baked into trailing Holt EWMA ratings.
"""

from src.agents.client import call_gemini_json


def _clamp_delta(val):
    try:
        num = float(val)
    except (TypeError, ValueError):
        return 0.0
    return round(max(-8.0, min(8.0, num)), 2)


def _fallback_medic(candidate, injury_meta, errors):
    direction = candidate.get("candidate_direction") or candidate.get("edge_direction") or "HOME"
    side = candidate.get("candidate_side") or candidate.get("recommended_side") or (
        candidate["home_team"] if direction == "HOME" else candidate["away_team"]
    )
    home_inj = injury_meta.get("home_injuries", [])
    away_inj = injury_meta.get("away_injuries", [])
    side_inj = home_inj if direction == "HOME" else away_inj

    home_out = int(injury_meta.get("home_out_count", 0) or 0)
    away_out = int(injury_meta.get("away_out_count", 0) or 0)
    side_out = home_out if direction == "HOME" else away_out
    opp_out = away_out if direction == "HOME" else home_out

    fresh_star_out = [
        i for i in side_inj
        if i.get("status") in ("Out", "Doubtful")
        and (i.get("ppg") or 0.0) >= 18.0
        and (i.get("missed_last_5") if i.get("missed_last_5") is not None else 0) <= 2
    ]
    star_q = [
        i for i in side_inj
        if i.get("status") in ("Questionable", "Day-To-Day")
        and (i.get("ppg") or 0.0) >= 20.0
    ]

    veto = False
    uncertainty = "LOW"
    summary = f"Deterministic Medic check: no disqualifying fresh star absence detected for {side}."
    key_q = []

    if fresh_star_out:
        p = fresh_star_out[0]
        veto = True
        uncertainty = "HIGH"
        summary = (
            f"Deterministic Medic VETO: {p['player']} ({p.get('ppg', 0):.1f} PPG) is {p['status']} "
            f"with only {p.get('missed_last_5', 0)}/5 recent games missed (likely unpriced by trailing ratings)."
        )
    elif side_out >= 3 and (side_out - opp_out) >= 2:
        veto = True
        uncertainty = "HIGH"
        summary = (
            f"Deterministic Medic VETO: {side} has {side_out} Out/Doubtful players vs {opp_out} for opponent."
        )
    elif star_q:
        p = star_q[0]
        uncertainty = "MEDIUM"
        key_q.append({
            "player": p["player"],
            "team": side,
            "est_swing_if_out": round(min(7.0, max(2.5, (p.get("ppg") or 20.0) * 0.2)), 1),
        })
        summary = (
            f"Deterministic Medic caution: {p['player']} ({p.get('ppg', 0):.1f} PPG) is {p['status']} on {side}; "
            f"lineup uncertainty elevated to MEDIUM."
        )

    return {
        "home_unpriced_injury_pts": 0.0,
        "away_unpriced_injury_pts": 0.0,
        "key_questionable": key_q,
        "uncertainty_level": uncertainty,
        "medic_veto": veto,
        "summary": summary,
        "model_used": "deterministic_fallback",
        "latency_ms": 0,
        "prompt_tokens": 0,
        "output_tokens": 0,
        "errors": errors,
    }


def run_medic_agent(candidate, enriched_injury_ctx):
    """
    Executes Agent 1 (The Medic) on a single Stage-0 candidate matchup.
    """
    injury_meta = enriched_injury_ctx if isinstance(enriched_injury_ctx, dict) else {"text": str(enriched_injury_ctx or "")}
    injury_text = injury_meta.get("text", "")
    direction = candidate.get("candidate_direction") or candidate.get("edge_direction") or "HOME"
    side = candidate.get("candidate_side") or candidate.get("recommended_side") or (
        candidate["home_team"] if direction == "HOME" else candidate["away_team"]
    )
    spread = candidate.get("candidate_spread")
    if spread is None:
        spread = candidate.get("target_spread")
    if spread is None:
        spread = candidate["vegas_home_spread"] if direction == "HOME" else candidate["vegas_away_spread"]

    prompt = f"""
You are **The Medic**, the NBA Injury & Rotation Valuator for CourtVision.
Your job is NOT to predict the whole game or pick a winner. Your ONLY job is to estimate **NEW, UNPRICED** injury impact relative to each team's last 5 games (our statistical model already uses trailing game margins).

Matchup Context:
- Game: {candidate['away_team']} @ {candidate['home_team']}
- Candidate Pick: {side} ({spread:+g}) [{direction}]
- Vegas Home Spread: {candidate['vegas_home_spread']:+g} | Model Raw Projected Home Spread: {candidate['projected_home_spread']:+g} (Raw Edge: +{candidate['edge_points']} pts)

Enriched ESPN Injury Report (includes PPG, MPG, missed_last_5, status date, and rotation notes):
{injury_text if injury_text else "No injury report available — treat uncertainty conservatively."}

Rules for Your Valuation:
1. If a player has `missed 4/5 recent` or `missed 5/5 recent`, their absence is **ALREADY baked into our trailing Holt EWMA rating** — assign `0.0` (do NOT double-count!).
2. Only assign negative point deltas (between `-8.0` and `0.0`) for **brand-new or newly worsened** Out/Doubtful rotation absences (`missed 0/5`, `1/5`, or `2/5 recent`). Sign convention: negative hurts that team (e.g., `-3.5` for a newly out All-Star). Reserve positive values (`+0.5` to `+3.0`) strictly for a major starter returning after missing recent games.
3. Deep bench players (<12 MPG, <6 PPG) are ~`0.0` pts.
4. Set `medic_veto = true` ONLY when a core star/key starter on the **recommended side ({side})** is **confirmed `Out` or `Doubtful`** and newly absent (`missed <= 2/5 recent`).
5. For **`Questionable` or `Day-To-Day`** stars on **{side}**, do **NOT** set `medic_veto = true` solely for Questionable/Day-To-Day status — instead list them in `key_questionable`, apply a probabilistic point haircut (e.g., `-1.5` to `-3.0` pts depending on likelihood and impact) to that team's `unpriced_injury_pts`, and set `uncertainty_level = "MEDIUM"` (reserve `"HIGH"` for confirmed fresh star absences or severely depleted rosters).
6. Set `uncertainty_level`: `"LOW"` (clear report), `"MEDIUM"` (Questionable/Day-To-Day star or moderate rotation uncertainty), or `"HIGH"` (confirmed fresh core-star absence or severely depleted roster).

Return ONLY valid JSON matching this schema:
{{
  "home_unpriced_injury_pts": <float between -8.0 and 8.0>,
  "away_unpriced_injury_pts": <float between -8.0 and 8.0>,
  "key_questionable": [{{"player": "<name>", "team": "<team>", "est_swing_if_out": <float 0-8>}}],
  "uncertainty_level": "LOW" | "MEDIUM" | "HIGH",
  "medic_veto": <true | false>,
  "summary": "<Concise 2-sentence summary separating fresh vs already-baked-in absences>"
}}
"""

    parsed, meta = call_gemini_json(prompt, max_output_tokens=450, temperature=0.1, role="medic")
    if parsed is None:
        return _fallback_medic(candidate, injury_meta, meta.get("errors", []))

    uncertainty = str(parsed.get("uncertainty_level", "LOW")).upper()
    if uncertainty not in ("LOW", "MEDIUM", "HIGH"):
        uncertainty = "MEDIUM"

    key_q_raw = parsed.get("key_questionable") or []
    key_q = []
    if isinstance(key_q_raw, list):
        for item in key_q_raw[:5]:
            if isinstance(item, dict) and item.get("player"):
                try:
                    swing = round(max(0.0, min(8.0, float(item.get("est_swing_if_out", 0.0) or 0.0))), 1)
                except (TypeError, ValueError):
                    swing = 0.0
                key_q.append({
                    "player": str(item.get("player")),
                    "team": str(item.get("team", "")),
                    "est_swing_if_out": swing,
                })

    home_delta = _clamp_delta(parsed.get("home_unpriced_injury_pts", 0.0))
    away_delta = _clamp_delta(parsed.get("away_unpriced_injury_pts", 0.0))
    medic_veto = bool(parsed.get("medic_veto", False))

    # Hard Python guardrail: protect against approving a newly-out high-usage star on our side
    side_inj = injury_meta.get("home_injuries", []) if direction == "HOME" else injury_meta.get("away_injuries", [])
    for p in side_inj:
        if (
            p.get("status") in ("Out", "Doubtful")
            and (p.get("ppg") or 0.0) >= 22.0
            and (p.get("missed_last_5") is not None and p["missed_last_5"] <= 1)
        ):
            medic_veto = True
            uncertainty = "HIGH"
            break

    return {
        "home_unpriced_injury_pts": home_delta,
        "away_unpriced_injury_pts": away_delta,
        "key_questionable": key_q,
        "uncertainty_level": uncertainty,
        "medic_veto": medic_veto,
        "summary": str(parsed.get("summary", "")).strip() or "Injury report audited.",
        "model_used": meta["model_used"],
        "latency_ms": meta["latency_ms"],
        "prompt_tokens": meta["prompt_tokens"],
        "output_tokens": meta["output_tokens"],
        "errors": meta["errors"],
    }
