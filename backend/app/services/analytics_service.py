from datetime import datetime, date
import io, uuid, pandas as pd
from google.cloud import bigquery, storage
from app.config import PROJECT_ID, BQ_DATASET, GCS_BUCKET

REQUIRED_COLS = ["medicine_name", "hospital_name", "available_stock", "daily_usage", "minimum_stock", "expiry_date", "location"]

def classify_item(available: float, daily_usage: float, min_stock: float, expiry_str: str):
    days_rem = round(available / daily_usage, 1) if daily_usage > 0 else 999.0
    exp_date = datetime.strptime(str(expiry_str)[:10], "%Y-%m-%d").date()
    days_to_exp = (exp_date - date.today()).days
    if days_rem <= 3 or available <= min_stock * 0.5 or days_to_exp <= 15:
        return days_rem, days_to_exp, "Critical", f"Lasts {days_rem}d (min {min_stock}); expires in {days_to_exp}d."
    elif days_rem <= 7 or available <= min_stock or days_to_exp <= 30:
        return days_rem, days_to_exp, "High", f"Short runway ({days_rem}d) or near expiry ({days_to_exp}d)."
    elif available > min_stock * 3 and days_rem > 45:
        return days_rem, days_to_exp, "Overstock", f"Surplus ({days_rem}d runway vs {min_stock} min)."
    return days_rem, days_to_exp, "Healthy", f"Adequate supply ({days_rem}d remaining)."

def process_and_store_csv(file_bytes: bytes, filename: str):
    df = pd.read_csv(io.BytesIO(file_bytes))
    df.columns = [c.strip().lower().replace(" ", "_") for c in df.columns]
    df.rename(columns={"daily_consumption": "daily_usage", "minimum_stock_level": "minimum_stock"}, inplace=True)
    missing = [c for c in REQUIRED_COLS if c not in df.columns]
    if missing:
        raise ValueError(f"Missing required columns: {missing}")
    df = df.dropna(subset=REQUIRED_COLS).drop_duplicates(subset=["medicine_name", "hospital_name"])
    dataset_id = f"ds_{uuid.uuid4().hex[:10]}"
    gcs_uri = f"local://{filename}"
    try:
        storage.Client(project=PROJECT_ID).bucket(GCS_BUCKET).blob(f"uploads/{dataset_id}_{filename}").upload_from_string(file_bytes, content_type="text/csv")
        gcs_uri = f"gs://{GCS_BUCKET}/uploads/{dataset_id}_{filename}"
    except Exception:
        pass
    rows, processed = [], []
    for _, r in df.iterrows():
        avail, usage, min_s, exp = float(r["available_stock"]), float(r["daily_usage"]), float(r["minimum_stock"]), str(r["expiry_date"])[:10]
        days_rem, days_exp, risk, reason = classify_item(avail, usage, min_s, exp)
        rec = {"record_id": uuid.uuid4().hex[:12], "dataset_id": dataset_id, "medicine_name": str(r["medicine_name"]).strip(), "hospital_name": str(r["hospital_name"]).strip(), "available_stock": avail, "daily_usage": usage, "minimum_stock": min_s, "expiry_date": exp, "location": str(r["location"]).strip(), "days_remaining": days_rem, "risk_level": risk}
        rows.append(rec)
        processed.append({**rec, "days_to_expiry": days_exp, "reason": reason})
    try:
        bigquery.Client(project=PROJECT_ID).insert_rows_json(f"{PROJECT_ID}.{BQ_DATASET}.medicine_inventory", rows)
    except Exception:
        pass
    return {"dataset_id": dataset_id, "gcs_uri": gcs_uri, "records": processed}

def compute_redistribution(records: list):
    by_med = {}
    for r in records:
        by_med.setdefault(r["medicine_name"], []).append(r)
    suggestions = []
    for med, items in by_med.items():
        shortages = [i for i in items if i["risk_level"] in ("Critical", "High")]
        surpluses = [i for i in items if i["risk_level"] == "Overstock" and i.get("days_to_expiry", 60) > 30]
        for s in shortages:
            needed = max(0.0, (s["minimum_stock"] * 1.5) - s["available_stock"])
            for donor in surpluses:
                spare = max(0.0, donor["available_stock"] - (donor["minimum_stock"] * 2.0))
                qty = round(min(needed, spare), 0)
                if qty > 0:
                    suggestions.append({"medicine_name": med, "from_hospital": donor["hospital_name"], "from_location": donor["location"], "to_hospital": s["hospital_name"], "to_location": s["location"], "suggested_quantity": qty, "expiry_date": donor["expiry_date"], "approval_status": "REQUIRES_HUMAN_APPROVAL"})
                    needed -= qty
    return suggestions
