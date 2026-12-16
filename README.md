# Pragati (ಪ್ರಗತಿ)

**Every Child Can Progress.**

Student Assessment, Progress Tracking and Academic Intelligence Platform.

## Quick Start

```bash
# Start all services (the canonical compose file is at the repository root)
docker compose up -d --build

# Seed the initial admin user and academic year (safe to re-run)
docker compose exec api /server seed

# Open in browser: http://localhost:5050
```

**Default admin:** `admin@pragati.edu` / `pragati123`

## Architecture

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | SvelteKit 2 + Svelte 5 (runes), Tailwind CSS 3 | SSR + SPA UI, mobile-responsive |
| Backend API | Go 1.23 + chi router | REST API, JWT auth, business logic |
| Database | PostgreSQL 16 | Primary data store; migrations run on startup |
| Cache | Redis 7 | Session/rate-limit support |

The browser calls the API at `http://<hostname>:9090`; SSR calls it via Docker DNS at `http://api:9090`. Both bases are defined in `frontend/src/lib/api/client.svelte.ts` (`VITE_API_URL` is not used).

| Service | Container port | Host port |
|---|---|---|
| web (SvelteKit) | 3000 | 5050 |
| api (Go) | 9090 | 9090 |
| db (PostgreSQL) | 5432 | 5432 |
| redis | 6379 | 6379 |

## Project Structure

```
backend/          # Go API server
  cmd/server/     # Server entry point (also handles `seed`)
  internal/
    auth/         # JWT, password hashing
    cce/          # CCE grade conversion
    config/       # Configuration
    database/     # PostgreSQL connection + migration runner
    handlers/     # HTTP handlers by module + route table
    middleware/   # Auth/RBAC, rate limiting, logging
    models/       # Data types
    services/     # GIFT/CSV importers, HPC grading
  migrations/     # Numbered SQL migration pairs (.up/.down)
  seeds/          # Pre-seeded staff users

frontend/         # SvelteKit application
  src/
    routes/       # Pages (SvelteKit file-based routing)
    lib/
      api/        # API client (token handling, refresh)
      stores/     # Auth state (Svelte 5 runes)
      types/      # TypeScript interfaces
      utils/      # Navigation, roles, question helpers
      components/ # Reusable UI components

docker/           # Dockerfile.api and Dockerfile.web
scripts/          # Question-bank GIFT files, generators/import helpers, server deploy script
```

## Features

- [x] Student CRUD with 9-digit SATS number, CSV import and bulk update
- [x] Class, section, subject and academic-year management
- [x] Role-based access control and JWT access/refresh tokens (email, staff mobile, student SATS+DOB login)
- [x] Assessment categories and marks entry (paste/validate/batch save, Excel import)
- [x] CCE conversion and grade registers for classes 6–10 (including SA oral for 6–7)
- [x] Question bank with MCQ/T-F/fill/short types and GIFT/CSV import
- [x] Quizzes: assignments, attempts, auto-grading and short-answer review
- [x] Holistic Progress Card (NEP 2020): config, learning outcomes, entries, PDF
- [x] Mentor-student management: assignments, attendance, logs, principal alerts/reports
- [x] Mark sheets, student report cards and mentor reports (print-ready)
- [x] Certificates: events, participants, signatories and signed document printing
- [x] Play zone (quizzes/leaderboard), team quizzes, map quizzes and bird catalog

## Development

```bash
# Backend (Go 1.23+)
cd backend
go run ./cmd/server
go run ./cmd/server seed
go test ./...

# Frontend (Node 22+)
cd frontend
npm run dev
npm run check
npm test -- --run

# Both services via Docker (from the repository root)
docker compose up -d --build
```

## API

All endpoints are prefixed with `/api/v1`. The authoritative route and RBAC table is `backend/internal/handlers/routes.go`.

## Deployment

`scripts/deploy.sh` pulls, rebuilds and restarts services on the production server (`/opt/apps/pragati`). There is no CD pipeline.

The optional `deploy.mjs` helper rebuilds only the web container via SSH. On Windows, save the password once — it is encrypted with Windows DPAPI for your user account and stored at `~/.pragati/deploy.pwd`, outside the repo — then deploy without typing it again:

```powershell
powershell -File scripts/save-deploy-password.ps1   # one-time setup
powershell -File scripts/deploy.ps1                 # each deploy
powershell -File scripts/deploy.ps1 --check         # verify SSH + server without redeploying
```

For non-Windows or CI, set `DEPLOY_PASSWORD` in the environment instead (`DEPLOY_PASSWORD='...' node deploy.mjs`); `DEPLOY_HOST` and `DEPLOY_USER` override the defaults. An SSH key is preferable to a password on shared/CI machines.

## License

Proprietary — All rights reserved.
