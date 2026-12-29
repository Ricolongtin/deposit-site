#!/usr/bin/env python3
"""Daily auto-update for deposit-site (Netlify private).

Rebuild data.json from collector CSV -> validate (maker-checker) ->
only replace data.json if validation passes -> optional deploy.

Usage:
  python3 update.py                 # rebuild + validate + replace data.json (no deploy)
  python3 update.py --dry-run       # rebuild to temp + validate, do not replace
  python3 update.py --deploy git    # after replace: git add/commit/push (Netlify auto-deploys)
  python3 update.py --deploy netlify# after replace: Netlify API zip deploy
                                    #   needs NETLIFY_AUTH_TOKEN + NETLIFY_SITE_ID in env
                                    #   (inject from secure vault; never store in files)

Exit codes: 0 ok / no change, 1 validation failed (old data.json kept), 2 deploy failed.
"""
import argparse, json, os, shutil, subprocess, sys, zipfile
from datetime import date, timedelta
from pathlib import Path

HERE = Path(__file__).parent
CSV = Path.home() / "workspace/research/bank-time-deposits/data/rates.csv"
DATA = HERE / "data.json"
TMP = HERE / "data.json.new"
LOG = HERE / "update.log"

def log(msg):
    line = f"{date.today().isoformat()} {msg}"
    print(line)
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(line + "\n")

def validate(new, old):
    """Structural + sanity checks. Returns (ok, report lines). Fixed best-rate
    cases are warnings only: rates legitimately change day to day."""
    errs, warns = [], []
    rows, banks = new.get("rows", []), new.get("banks", [])
    if not (250 <= len(rows) <= 600):
        errs.append(f"row count {len(rows)} outside 250-600")
    if len(banks) < 18:
        errs.append(f"bank count {len(banks)} < 18")
    if old and len(rows) < 0.8 * len(old.get("rows", [])):
        errs.append(f"rows dropped >20%: {len(old['rows'])} -> {len(rows)}")
    if old and set(old.get("banks", [])) - set(banks):
        warns.append(f"banks disappeared: {sorted(set(old['banks']) - set(banks))}")
    dd = new.get("dataDate", "")
    try:
        d = date.fromisoformat(dd)
        if d < date.today() - timedelta(days=3):
            errs.append(f"dataDate {dd} stale >3 days (collector may have failed)")
        if d > date.today():
            errs.append(f"dataDate {dd} in future")
    except ValueError:
        errs.append(f"dataDate unparseable: {dd!r}")
    for i, r in enumerate(rows):
        if r["currency"] not in ("HKD", "USD"): errs.append(f"row{i} currency {r['currency']}"); break
        if r["tenor"] not in (3, 6, 12): errs.append(f"row{i} tenor {r['tenor']}"); break
        if r["funds"] not in ("new", "existing", "unspecified"): errs.append(f"row{i} funds {r['funds']}"); break
        if not (0 < r["rate"] < 10): errs.append(f"row{i} rate {r['rate']}"); break
        if not r["bank"]: errs.append(f"row{i} empty bank"); break
    # coverage: every currency x tenor x verified funds must have some rows
    for cur in ("HKD", "USD"):
        for tenor in (3, 6, 12):
            for funds in ("new", "existing"):
                n = sum(1 for r in rows if r["currency"] == cur and r["tenor"] == tenor and r["funds"] == funds)
                if n == 0:
                    warns.append(f"no verified rows {cur} {tenor}M {funds}")
    # expiry gate sanity: rows expiring before dataDate must not be rankable;
    # app.js enforces at read time; here just report expired share
    expired = sum(1 for r in rows if r.get("expiry") and r["expiry"] < dd)
    if expired:
        warns.append(f"{expired} rows already expired at dataDate (read-time gate excludes them)")
    return errs, warns

def deploy_git():
    if not (HERE / ".git").exists():
        log("DEPLOY git: no .git repo here yet - see AUTO-UPDATE.md step A"); return 2
    subprocess.run(["git", "-C", str(HERE), "add", "data.json"], check=True)
    diff = subprocess.run(["git", "-C", str(HERE), "diff", "--cached", "--quiet"])
    if diff.returncode == 0:
        log("DEPLOY git: data.json unchanged, nothing to push"); return 0
    subprocess.run(["git", "-C", str(HERE), "commit", "-m",
                    f"data: deposit rates {date.today().isoformat()}"], check=True)
    env = dict(os.environ)
    proxy = HERE / "ssh-proxy.py"  # VM egress proxy: SSH only via CONNECT to ssh.github.com:443
    if proxy.exists():
        key = Path.home() / ".ssh" / "id_ed25519"  # ssh otherwise looks in passwd home (/root)
        env["GIT_SSH_COMMAND"] = (f"ssh -i {key} -o IdentitiesOnly=yes -p 443 "
            "-o StrictHostKeyChecking=accept-new "
            f"-o ConnectTimeout=20 -o ProxyCommand='python3 {proxy} %h %p'")
    r = subprocess.run(["git", "-C", str(HERE), "push", "origin", "main"], env=env)
    log(f"DEPLOY git: push exit {r.returncode} (Netlify auto-deploys on push)")
    return 0 if r.returncode == 0 else 2

def deploy_netlify():
    token, site = os.environ.get("NETLIFY_AUTH_TOKEN"), os.environ.get("NETLIFY_SITE_ID")
    if not token or not site:
        log("DEPLOY netlify: NETLIFY_AUTH_TOKEN / NETLIFY_SITE_ID not in env "
            "(inject from secure vault, never commit) - see AUTO-UPDATE.md step B"); return 2
    zpath = HERE / "deploy.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for name in ("index.html", "app.js", "styles.css", "data.json", "netlify.toml"):
            if (HERE / name).exists():
                z.write(HERE / name, name)
    r = subprocess.run(["curl", "-sS", "-X", "POST",
                        f"https://api.netlify.com/api/v1/sites/{site}/deploys",
                        "-H", f"Authorization: Bearer {token}",
                        "-H", "Content-Type: application/zip",
                        "--data-binary", f"@{zpath}"],
                       capture_output=True, text=True)
    ok = r.returncode == 0 and '"id"' in r.stdout
    log(f"DEPLOY netlify: {'ok' if ok else 'FAILED'} http-response-bytes={len(r.stdout)}")
    return 0 if ok else 2

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--deploy", choices=("none", "git", "netlify"), default="none")
    a = ap.parse_args()

    old = json.loads(DATA.read_text(encoding="utf-8")) if DATA.exists() else None
    r = subprocess.run([sys.executable, str(HERE / "build_data.py"), str(CSV), str(TMP)],
                       capture_output=True, text=True)
    log("BUILD " + (r.stdout.strip() or r.stderr.strip()))
    if r.returncode != 0:
        log("FAIL build_data.py, old data.json kept"); return 1
    new = json.loads(TMP.read_text(encoding="utf-8"))
    errs, warns = validate(new, old)
    for w in warns: log("WARN " + w)
    if errs:
        for e in errs: log("FAIL " + e)
        TMP.unlink(missing_ok=True)
        log("Validation failed, old data.json kept, no deploy"); return 1
    log(f"VALIDATE PASS rows={len(new['rows'])} banks={len(new['banks'])} dataDate={new['dataDate']}"
        + (f" (was rows={len(old['rows'])} dataDate={old['dataDate']})" if old else ""))
    if a.dry_run:
        TMP.unlink(missing_ok=True); log("DRY-RUN: data.json not replaced"); return 0
    shutil.copy(DATA, HERE / "data.json.bak") if DATA.exists() else None
    TMP.replace(DATA)
    log("data.json replaced (backup data.json.bak)")
    if a.deploy == "git": return deploy_git()
    if a.deploy == "netlify": return deploy_netlify()
    log("No deploy requested"); return 0

if __name__ == "__main__":
    sys.exit(main())
