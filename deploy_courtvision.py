#!/usr/bin/env python3
"""
Deploy script for CourtVision to GitHub Pages (PDub1101/court-vision).
Uses the stored GitHub token from sharp-newton.

Safety default: ONLY uploads code, workflow, UI, and documentation files so live
runtime bankroll state (`data/bankroll_state.json`, active bets, `decision_basis.json`,
`courtvision_data.js`) managed by GitHub Actions is NEVER accidentally overwritten.
Pass `--include-state` only when intentionally pushing state files.
"""

from __future__ import annotations
import argparse
import base64
import hashlib
import time
from pathlib import Path
import requests

WORKSPACE = Path(__file__).resolve().parent
TOKEN_FILE = Path(r"c:\Users\pwgmc\Documents\antigravity\sharp-newton\.github_token")
REPO_NAME = "court-vision"

CODE_AND_UI_FILES = [
    "index.html",
    "app.js",
    "README.md",
    "requirements.txt",
    "MULTI_AGENT_UPGRADE_PLAN.md",
    "MULTI_AGENT_WORKFLOW_REPORT.md",
    "CourtVision_v3_Checkpoints.md",
    ".gitignore",
    ".nojekyll",
    ".github/workflows/daily_courtvision.yml",
    "update_model.py",
    "deploy_courtvision.py",
    "docs/index.html",
    "docs/app.js",
    "docs/.nojekyll",
    "src/data_fetcher.py",
    "src/quant_model.py",
    "src/gemini_veto.py",
    "src/bankroll_manager.py",
    "src/grader.py",
    "src/forecaster.py",
    "src/train_model.py",
    "src/agents/__init__.py",
    "src/agents/client.py",
    "src/agents/medic.py",
    "src/agents/scout.py",
    "src/agents/chair.py",
    "src/agents/postmortem.py",
    "src/agents/orchestrator.py",
]

RUNTIME_STATE_FILES = [
    "data/bankroll_state.json",
    "data/decision_basis.json",
    "data/line_snapshots.json",
    "data/courtvision_data.js",
    "docs/courtvision_data.js",
    "courtvision_data.js",
]


def deploy(include_state: bool = False):
    if not TOKEN_FILE.exists():
        raise FileNotFoundError(f"GitHub token not found at {TOKEN_FILE}")

    token = TOKEN_FILE.read_text(encoding="utf-8").strip()
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }

    # 1. Verify user
    user_resp = requests.get("https://api.github.com/user", headers=headers, timeout=10)
    user_resp.raise_for_status()
    username = user_resp.json()["login"]
    print(f"Authenticated as GitHub user: {username}")

    # 2. Check / Create repo
    repo_url = f"https://api.github.com/repos/{username}/{REPO_NAME}"
    check = requests.get(repo_url, headers=headers, timeout=10)
    if check.status_code == 404:
        print(f"Creating public repository {username}/{REPO_NAME}...")
        create_resp = requests.post(
            "https://api.github.com/user/repos",
            headers=headers,
            json={
                "name": REPO_NAME,
                "description": "CourtVision — Autonomous AI NBA Spread Radar & $1,000 Paper Bankroll Simulation",
                "public": True,
                "auto_init": True,
            },
            timeout=15,
        )
        create_resp.raise_for_status()
        time.sleep(2)
    else:
        print(f"Repository {username}/{REPO_NAME} already exists.")

    files_to_upload = list(CODE_AND_UI_FILES)
    if include_state:
        print("WARNING: --include-state enabled; runtime ledger/state files will be uploaded.")
        files_to_upload.extend(RUNTIME_STATE_FILES)
    else:
        print("Safe mode: code/UI/workflow/docs only (live bankroll & active bets preserved on GitHub).")

    # 3. Upload each file
    for rel_path in files_to_upload:
        full_path = WORKSPACE / rel_path
        if not full_path.exists():
            print(f"Skipping missing file: {rel_path}")
            continue

        raw_bytes = full_path.read_bytes()
        git_blob_sha = hashlib.sha1(f"blob {len(raw_bytes)}\0".encode("ascii") + raw_bytes).hexdigest()
        content_b64 = base64.b64encode(raw_bytes).decode("ascii")
        api_path = f"https://api.github.com/repos/{username}/{REPO_NAME}/contents/{rel_path}"

        existing = requests.get(api_path, headers=headers, timeout=10)
        payload = {
            "message": f"Deploy {rel_path}",
            "content": content_b64,
            "branch": "main",
        }
        if existing.status_code == 200:
            remote_sha = existing.json()["sha"]
            if remote_sha == git_blob_sha:
                print(f"Unchanged: {rel_path} (skipped)")
                continue
            payload["sha"] = remote_sha

        put_resp = requests.put(api_path, headers=headers, json=payload, timeout=30)
        put_resp.raise_for_status()
        print(f"Uploaded: {rel_path}")

    # 4. Enable GitHub Pages if not enabled
    pages_api = f"https://api.github.com/repos/{username}/{REPO_NAME}/pages"
    pages_check = requests.get(pages_api, headers=headers, timeout=10)
    if pages_check.status_code == 404:
        print("Enabling GitHub Pages on branch 'main'...")
        p_resp = requests.post(
            pages_api,
            headers=headers,
            json={"source": {"branch": "main", "path": "/"}},
            timeout=15,
        )
        if p_resp.status_code in (201, 200):
            print("GitHub Pages enabled successfully!")
        else:
            print(f"Note on enabling Pages: {p_resp.status_code} - {p_resp.text}")
    else:
        print("GitHub Pages is already configured.")

    print("\n" + "=" * 60)
    print(" CourtVision Deployment Complete!")
    print(f" Repository: https://github.com/{username}/{REPO_NAME}")
    print(f" Live Site:  https://{username}.github.io/{REPO_NAME}/")
    print("=" * 60)


def main():
    parser = argparse.ArgumentParser(description="Deploy CourtVision safely to GitHub Pages")
    parser.add_argument(
        "--include-state",
        action="store_true",
        help="Also upload runtime state files (data/bankroll_state.json, decision_basis.json, courtvision_data.js)",
    )
    args = parser.parse_args()
    deploy(include_state=args.include_state)


if __name__ == "__main__":
    main()
