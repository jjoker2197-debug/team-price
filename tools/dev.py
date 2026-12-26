"""The whole app on your own computer: python tools/dev.py [port]. Teams are kept in backend/dev.db."""

import os
import sys
from pathlib import Path

BACK = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACK))
os.environ.setdefault("TEAMPRICE_DB", str(BACK / "dev.db"))
os.environ.setdefault("ADMIN_KEY", "only-for-this-computer")  # opens #admin here; the real server has its own
os.environ.setdefault("PRICEFAIR_API", "https://pricefair-api.onrender.com")

import uvicorn

if __name__ == "__main__":
    uvicorn.run("teamprice.api:app", host="127.0.0.1", port=int(sys.argv[1]) if len(sys.argv) > 1 else 8130, log_level="warning")
