import os
PROJECT_ID = os.getenv("GOOGLE_CLOUD_PROJECT", "gdp-event-6mhyr7")
LOCATION = os.getenv("GOOGLE_CLOUD_LOCATION", "asia-south1")
BQ_DATASET = os.getenv("BQ_DATASET", "medistock_data")
GCS_BUCKET = os.getenv("GCS_BUCKET", "medistock-uploads-gdp-event-6mhyr7")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
