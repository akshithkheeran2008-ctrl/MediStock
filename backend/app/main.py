import os
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from app.services.analytics_service import process_and_store_csv, compute_redistribution
from app.agents.orchestrator import run_agentic_query

app = FastAPI(title="MediStock Agentic Healthcare Supply Intelligence API", version="17.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

ACTIVE_STATE = {"dataset_id": "sample_default", "gcs_uri": "local://data/medistock-dataset.csv", "records": []}

def _load_default_dataset():
    for fname in ["medistock-dataset.csv", "sample_inventory.csv"]:
        sample_path = os.path.join(os.path.dirname(__file__), "../data", fname)
        if os.path.exists(sample_path):
            with open(sample_path, "rb") as f:
                try:
                    ACTIVE_STATE.update(process_and_store_csv(f.read(), fname))
                    break
                except Exception:
                    pass

_load_default_dataset()

class AssistantRequest(BaseModel):
    question: str

@app.get("/health")
def health():
    return {"status": "healthy", "service": "medistock-api", "active_dataset": ACTIVE_STATE["dataset_id"], "record_count": len(ACTIVE_STATE["records"])}

@app.get("/api/inventory")
def get_inventory():
    records = ACTIVE_STATE["records"]
    return {
        "dataset_id": ACTIVE_STATE["dataset_id"],
        "gcs_uri": ACTIVE_STATE["gcs_uri"],
        "summary": {
            "total_medicines": len({r["medicine_name"] for r in records}),
            "total_units": sum(r["available_stock"] for r in records),
            "critical_count": sum(1 for r in records if r["risk_level"] == "Critical"),
            "hospitals_count": len({r["hospital_name"] for r in records}),
        },
        "records": records,
        "redistributions": compute_redistribution(records),
    }

@app.post("/api/upload")
async def upload_dataset(file: UploadFile = File(...)):
    if not file.filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only CSV files are supported.")
    try:
        res = process_and_store_csv(await file.read(), file.filename)
        ACTIVE_STATE.update(res)
        return {"message": "Dataset validated, archived to GCS, and loaded into BigQuery.", **get_inventory()}
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))

@app.post("/api/assistant")
def ask_assistant(req: AssistantRequest):
    if not req.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")
    return run_agentic_query(req.question, ACTIVE_STATE["records"])


@app.get("/api/transfers")
def get_transfers():
    reds = compute_redistribution(ACTIVE_STATE["records"])
    transfers = []
    for idx, r in enumerate(reds, start=1):
        transfers.append({
            "id": f"TRF-{idx:03d}",
            "medicine": r["medicine_name"],
            "fromHospital": r["from_hospital"],
            "toHospital": r["to_hospital"],
            "quantity": int(r["suggested_quantity"]),
            "expiryDate": r["expiry_date"],
            "status": "pending",
        })
    return {"transfers": transfers}

@app.post("/api/transfers/{transfer_id}/{decision}")
def decide_transfer(transfer_id: str, decision: str):
    return {"id": transfer_id, "decision": decision, "status": "approved" if decision == "approve" else "rejected"}

@app.post("/api/auth/login")
def login(payload: dict):
    return {"token": "medistock-cloudrun-session", "user": {"name": payload.get("username", "Coordinator")}}

@app.post("/api/auth/logout")
def logout():
    return {"ok": True}
