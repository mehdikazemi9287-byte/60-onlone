# Convenience targets. Everything here is the exact command AUDIT_EVIDENCE.md cites.
SHELL := /bin/bash
export SECRET_KEY ?= $(shell python3 -c "import secrets;print(secrets.token_hex(32))")
export DATABASE_URL ?= sqlite:///$(CURDIR)/backend/data/70online.db

.PHONY: install migrate seed test test-backend test-frontend build e2e ui run-backend run-frontend clean

install:
	pip install -r backend/requirements-dev.txt
	cd frontend && npm ci

migrate:
	cd backend && python3 -m scripts.migrate

seed: migrate
	cd backend && python3 -m scripts.seed

test-backend:
	cd backend && python3 -m unittest discover -s tests -p "test_*.py" -v

test-frontend:
	cd frontend && npm test

test: test-backend test-frontend

build:
	cd frontend && npm run build

run-backend: seed
	cd backend && python3 -m app.main

run-frontend:
	cd frontend && node server.js

e2e:
	bash scripts/e2e_flow1.sh
	bash scripts/e2e_phase2.sh

ui:
	FRONTEND=http://localhost:3000 node scripts/ui_smoke.mjs
	FRONTEND=http://localhost:3000 node scripts/ui_smoke_phase2.mjs

clean:
	rm -rf backend/data frontend/dist screenshots
	find . -name __pycache__ -type d -prune -exec rm -rf {} +
