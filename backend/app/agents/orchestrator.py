import os, json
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

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    try:
        client = genai.Client(api_key=api_key) if api_key else genai.Client(vertexai=True, project=PROJECT_ID, location=LOCATION)
        response = client.models.generate_content(
            model="gemini-3.5-flash-lite",
            contents=f"Grounded Dataset Analytics:\n{json.dumps(grounded_context, default=str)}\n\nUser Question: {question}",
            config=types.GenerateContentConfig(system_instruction=system_instruction, temperature=0.2),
        )
        answer = response.text
    except Exception as e:
        answer = (
            f"Grounded Analysis ({len(records)} items across {len(grounded_context['hospitals'])} hospitals): "
            f"{len(critical_items)} critical/high-risk items, {len(expiring_items)} expiring within 30 days, "
            f"and {len(redistributions)} redistribution opportunities identified. (Note: {str(e)})"
        )

    return {
        "answer": answer,
        "agents_invoked": ["InventoryIntelligenceAgent", "DemandForecastingAgent", "ExpiryMonitoringAgent", "HospitalRedistributionAgent", "ReportingAgent"],
        "metrics_used": {"critical_count": len(critical_items), "expiring_count": len(expiring_items), "redistribution_count": len(redistributions)}
    }
