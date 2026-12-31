#!/usr/bin/env bash
# Runs on the EC2 host (called by .github/workflows/trivy.yml over SSH, or by hand).
set -euo pipefail

cd ~/ai-treasurer

# --ff-only: never create a merge commit on the server; stop if its checkout has diverged
git pull --ff-only origin main

cd deployment

docker compose down --rmi local --volumes --remove-orphans

docker system prune -a -f

docker compose build --no-cache

docker compose up -d

docker compose ps
