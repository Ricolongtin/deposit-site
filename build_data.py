#!/usr/bin/env python3
"""Build data.json from collector CSV: latest collector day + manual verified rows, deduped.
Usage: python3 build_data.py [rates.csv] [data.json]"""
import csv, json, re, sys
from pathlib import Path
src = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home()/"workspace/research/bank-time-deposits/data/rates.csv"
out = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent/"data.json"
rows = list(csv.DictReader(open(src, encoding="utf-8")))
latest = max(r["observed_at"][:10] for r in rows)
coll = [r for r in rows if r["observed_at"].startswith(latest)]
manual = [r for r in rows if "manual" in (r.get("source_name") or "")]
# newer manual supersedes older identical offer
m = {}
for r in sorted(manual, key=lambda x: x["observed_at"]):
    m[(r["bank"],r["currency"],r["tenor_months"],r["funds_type"],r["min_amount"],r["rate_pct"],r["channel"])] = r
manual = list(m.values())
# Manual rows explicitly marked "supersedes aggregator" (official app
# verification, e.g. CNCBI 3.40% vs etnet 3.41% 2026-12-29) supersede
# collector rows for same bank/currency/tenor/funds/min even when the
# rate differs. Without this both rank and the wrong rate wins. Narrow
# marker avoids dropping legit channel variants from other manual rows.
manual_official_keys = {(r["bank"],r["currency"],r["tenor_months"],r["funds_type"],r["min_amount"])
                        for r in manual if "supersedes aggregator" in (r.get("conditions") or "")}
coll = [r for r in coll
        if (r["bank"],r["currency"],r["tenor_months"],r["funds_type"],r["min_amount"])
        not in manual_official_keys]
# dedupe exact offer across collector+manual, prefer official
seen = {}
for r in coll + manual:
    k = (r["bank"],r["currency"],r["tenor_months"],r["funds_type"],r["rate_pct"],r["min_amount"])
    if k not in seen or r["source_type"] == "official":
        seen[k] = r
merged = list(seen.values())

def expiry(cond):
    pats = [r"(?:promotion to|to|until|expir\w*|優惠至|至)\s*(20\d\d)[-/年](\d{1,2})[-/月](\d{1,2})",
            r"(20\d\d)-(\d{2})-(\d{2})[^.]{0,20}(?:expir|到期)"]
    for p in pats:
        mm = re.search(p, cond or "", re.I)
        if mm:
            return f"{mm.group(1)}-{int(mm.group(2)):02d}-{int(mm.group(3)):02d}"
    months = {m:i+1 for i,m in enumerate(["january","february","march","april","may","june","july","august","september","october","november","december"])}
    mm = re.search(r"(?:until|to|expir\w*)[^.]{0,15}?(\d{1,2})\s+(january|february|march|april|may|june|july|august|september|october|november|december)\s+(20\d\d)", cond or "", re.I)
    if mm:
        return f"{mm.group(3)}-{months[mm.group(2).lower()]:02d}-{int(mm.group(1)):02d}"
    return None

def min_amt(s):
    mm = re.search(r"([\d,]+)", s or "")
    return int(mm.group(1).replace(",", "")) if mm else 0

data = {
  "dataDate": latest,
  "generatedNote": "Latest collector day + manually verified rows, exact-offer deduped (official preferred). Counts differ from Space snapshot counting method.",
  "banks": sorted(set(r["bank"] for r in merged)),
  "rows": [{
    "bank": r["bank"], "currency": r["currency"], "tenor": int(r["tenor_months"]),
    "funds": r["funds_type"], "rate": float(r["rate_pct"]), "min": min_amt(r["min_amount"]),
    "minLabel": r["min_amount"], "channel": r["channel"], "conditions": r["conditions"],
    "sourceUrl": r["source_url"], "sourceType": r["source_type"], "sourceName": r["source_name"],
    "confidence": r["confidence"], "observedAt": r["observed_at"][:10], "expiry": expiry(r["conditions"]),
  } for r in merged],
}
out.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"dataDate={latest} collector={len(coll)} manualRetained={len(manual)} merged={len(merged)} banks={len(data['banks'])} -> {out}")
