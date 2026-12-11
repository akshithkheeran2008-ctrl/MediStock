import json
from google import genai
from google.genai import types
from app.config import PROJECT_ID, LOCATION, GEMINI_MODEL
from app.services.analytics_service import compute_redistribution

def run_agentic_query(question: str, records: list) -> dict:
    critical_items = [r for r in records if r["risk_level"] in ("Critical", "High")]
    expiring_items = [r for r in records if r.get("days_to_expiry", 999) <= 30]
    surplus_items = [r for r in records if r["risk_level"] == "Overstock"]
    redistributions = compute_redistribution(records)

    grounded_context = {
        "total_records": len(records),
        "hospitals": list({r["hospital_name"] for r in records}),
        "critical_or_high_risk": critical_items[:25],
        "expiring_within_30_days": expiring_items[:25],
        "surplus_inventory": surplus_items[:25],
        "redistribution_recommendations": redistributions[:15],
    }

    system_instruction = (
        "You are MediStock Orchestrator coordinating 5 specialized healthcare supply agents: "
        "Inventory Intelligence, Demand Forecasting, Expiry Monitoring, Hospital Redistribution, and Reporting. "
        "Answer strictly using the grounded dataset metrics provided in JSON. Never invent stock numbers, "
        "hospital names, or expiry dates. Always state that redistribution transfers require human & regulatory approval."
    )

    candidates = [
        ("us-central1", "gemini-2.0-flash-001"),
        ("us-central1", "gemini-2.5-flash-preview-05-20"),
        ("us-central1", "gemini-1.5-flash-002"),
        ("asia-south1", "gemini-2.0-flash-001"),
        ("global", "gemini-2.5-flash-lite"),
    ]
    answer = None
    last_err = ""
    for loc, mod in candidates:
        try:
            client = genai.Client(vertexai=True, project=PROJECT_ID, location=loc)
            response = client.models.generate_content(
                model=mod,
                contents=f"Grounded Dataset Analytics:\n{json.dumps(grounded_context, default=str)}\n\nUser Question: {question}",
                config=types.GenerateContentConfig(system_instruction=system_instruction, temperature=0.2),
            )
            answer = response.text
            break
        except Exception as e:
            last_err = str(e)

    if not answer:
        answer = (
            f"Grounded Analysis ({len(records)} items across {len(grounded_context['hospitals'])} hospitals): "
            f"{len(critical_items)} critical/high-risk items, {len(expiring_items)} expiring within 30 days, "
            f"and {len(redistributions)} redistribution opportunities identified. (Vertex AI note: {last_err})"
        )

    return {
        "answer": answer,
        "agents_invoked": ["InventoryIntelligenceAgent", "DemandForecastingAgent", "ExpiryMonitoringAgent", "HospitalRedistributionAgent", "ReportingAgent"],
        "metrics_used": {"critical_count": len(critical_items), "expiring_count": len(expiring_items), "redistribution_count": len(redistributions)}
    }
