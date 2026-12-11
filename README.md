# MediStock Season 17: Agentic Healthcare Supply Intelligence on Google Cloud

An Agentic Data Science platform built on **Google Cloud** that ingests hospital medicine inventory datasets, detects stockout and expiry risks, forecasts consumption runways, and recommends human-approved inter-hospital medicine redistributions.

## Architecture
- **Frontend:** React + Vite Dashboard
- **Backend:** Python + FastAPI (`backend/app/main.py`)
- **Cloud Run (`asia-south1`):** `https://medistock-api-736891903208.asia-south1.run.app`
- **BigQuery (`medistock_data`):** Structured inventory, consumption, and redistribution warehouse
- **Cloud Storage:** Raw CSV dataset archival (`gs://medistock-uploads-gdp-event-6mhyr7`)
- **Multi-Agent Orchestrator + Gemini (`gemini-3.5-flash-lite`):** Coordinates Inventory Intelligence, Demand Forecasting, Expiry Monitoring, Hospital Redistribution, and Reporting agents.

## API Endpoints
- `GET /health` — Service and active dataset status
- `GET /api/inventory` — Inventory risk classifications and redistribution recommendations
- `POST /api/upload` — CSV validation, Cloud Storage archival, and BigQuery ingestion
- `POST /api/assistant` — Grounded natural-language multi-agent reasoning
