"""
Shared Gemini JSON client for CourtVision multi-agent audits.
Prioritizes fast, reliable Flash-Lite models with retry backoff and falls back
gracefully to gemini-3.8-flash (LOW thinking) before reporting failure.
"""

import os
import json
import re
import time
from dotenv import load_dotenv

load_dotenv()

GEMINI_MODEL_CHAIN = [
    {"model": "gemini-3.5-flash-lite", "timeout_ms": 15000, "attempts": 3, "initial_delay": 1.0, "thinking_level": None},
    {"model": "gemini-3.1-flash-lite", "timeout_ms": 15000, "attempts": 2, "initial_delay": 1.0, "thinking_level": None},
    {"model": "gemini-3.8-flash", "timeout_ms": 20000, "attempts": 1, "initial_delay": None, "thinking_level": "LOW"},
]


def _get_api_key():
    return os.getenv("GEMINI_API_KEY", "").strip()


def _parse_json_response(raw_text):
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    return json.loads(text)


def call_gemini_json(prompt, max_output_tokens=512, temperature=0.15, role="agent"):
    """
    Calls the Gemini model chain expecting a strict JSON object response.
    Returns (parsed_dict_or_None, meta_dict).
    """
    api_key = _get_api_key()
    meta = {
        "role": role,
        "model_used": "deterministic_fallback",
        "latency_ms": 0,
        "prompt_tokens": 0,
        "output_tokens": 0,
        "errors": [],
    }

    if not api_key:
        meta["errors"].append("GEMINI_API_KEY not set")
        return None, meta

    try:
        from google import genai
        from google.genai import types
    except Exception as e:
        meta["errors"].append(f"google-genai import error: {type(e).__name__}: {e}")
        return None, meta

    for entry in GEMINI_MODEL_CHAIN:
        model_name = entry["model"]
        t0 = time.time()
        try:
            retry_kwargs = {"attempts": entry["attempts"]}
            if entry.get("initial_delay") is not None:
                retry_kwargs["initial_delay"] = entry["initial_delay"]

            http_options = types.HttpOptions(
                timeout=entry["timeout_ms"],
                retry_options=types.HttpRetryOptions(**retry_kwargs),
            )
            client = genai.Client(api_key=api_key, http_options=http_options)

            cfg_kwargs = {
                "response_mime_type": "application/json",
                "temperature": temperature,
                "max_output_tokens": max_output_tokens,
            }
            if entry.get("thinking_level"):
                cfg_kwargs["thinking_config"] = types.ThinkingConfig(
                    thinking_level=entry["thinking_level"]
                )

            response = client.models.generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(**cfg_kwargs),
            )

            parsed = _parse_json_response(response.text)
            if not isinstance(parsed, dict):
                raise ValueError(f"Expected JSON object, got {type(parsed).__name__}")

            usage = getattr(response, "usage_metadata", None)
            meta["model_used"] = model_name
            meta["latency_ms"] = int(round((time.time() - t0) * 1000))
            meta["prompt_tokens"] = int(getattr(usage, "prompt_token_count", 0) or 0)
            meta["output_tokens"] = int(getattr(usage, "candidates_token_count", 0) or 0)
            return parsed, meta
        except Exception as e:
            elapsed = int(round((time.time() - t0) * 1000))
            err_msg = f"{model_name} ({elapsed}ms): {type(e).__name__}: {e}"
            meta["errors"].append(err_msg)
            print(f"[Agent:{role}] Model failed — {err_msg}")

    return None, meta
