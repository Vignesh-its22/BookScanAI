#!/usr/bin/env bash
set -e

sudo service mysql start || true
(cd backend && uvicorn app.main:app --host 0.0.0.0 --port 8000) &
(cd frontend && npm run dev -- --host 0.0.0.0 --port 5173) &
wait
