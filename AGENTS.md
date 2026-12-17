# Pragati — AI Agent Instructions

Pragati is a school management system aligned with India's NEP 2020 (National Education Policy). It covers academics, assessments (CCE pattern), holistic progress cards (HPC), quizzes, mentor tracking, and certificates. The system serves admin, principal, teacher, special educator, student, and parent roles.

---

## Architecture

```
Browser → http://localhost:5050 (SvelteKit SSR/SPA)
              ↓ client-side fetch
         http://localhost:9090/api/v1 (Go REST API)
              ↓ pgx
         PostgreSQL :5432 + Redis :6379
```

| Layer | Stack |
|-------|-------|
| Frontend | SvelteKit 3 + Svelte 5 (runes), TypeScript 6, Tailwind CSS 3, Vite 8 (Rolldown), adapter-node 6 |
| Backend | Go 1.23, chi router, pgx (PostgreSQL), JWT auth, zerolog |
| Database | PostgreSQL 16 (pgcrypto, uuid-ossp, pg_trgm extensions) |
| Cache | Redis 7 |
| Deploy | Docker Compose, 4 services: web, api, db, redis |

All API routes live under `/api/v1`. The frontend SSR calls the API via Docker internal DNS (`http://api:9090`); browser-side calls use `http://{hostname}:9090`.

---

## Project Structure

```
pragati/
├── backend/
│   ├── cmd/server/main.go          # Entry point, seed admin user
│   ├── internal/
│   │   ├── auth/jwt.go             # JWT gen/validate, bcrypt
│   │   ├── config/config.go        # Env var loading
│   │   ├── cce/cce.go              # CCE grading logic (classes 6-10)
│   │   ├── database/db.go          # pgx pool, auto-migration runner
│   │   ├── handlers/               # 20 Go files, 109 route registrations
│   │   │   ├── routes.go           # Route definitions + RBAC
│   │   │   ├── auth.go, students.go, classes.go, subjects.go,
│   │   │   │   categories.go, assessments.go, marks.go, questions.go,
│   │   │   │   quiz.go, play.go, team_quiz.go, map_quiz.go,
│   │   │   │   dashboard.go, hpc.go, mentors.go, reports.go,
│   │   │   │   certificates.go, users.go, teachers.go, render.go
│   │   ├── middleware/             # Authenticate, RequireRole, RateLimiter, logging
│   │   ├── models/                 # Go structs (10 files)
│   │   └── services/
│   │       ├── question_import/    # gift.go (math-aware parser), csv.go + tests
│   │       └── hpc/                # grades.go + tests
│   ├── migrations/                 # 20 numbered migration pairs (.up/.down.sql)
│   ├── seeds/staff.sql             # 12 pre-seeded staff users
│   └── go.mod
├── frontend/
│   ├── src/
│   │   ├── app.html, app.css
│   │   ├── lib/
│   │   │   ├── api/client.svelte.ts   # API client (token mgmt, auto-refresh)
│   │   │   ├── stores/auth.svelte.ts  # Auth state (Svelte 5 runes)
│   │   │   ├── types/index.ts         # All TypeScript interfaces
│   │   │   ├── utils/              # nav.ts, roles.ts, questionUtils.ts, tabs.ts
│   │   │   └── components/         # Button, Select, Pagination, SearchFilter,
│   │   │       # MathText, Modal, Toast, MapQuiz, BirdShape,
│   │   │       # layout/, mentors/, hpc/ subfolders
│   │   └── routes/                # File-based pages (see table below)
│   ├── static/fonts/, logos/
│   ├── package.json
│   ├── vite.config.ts         # SvelteKit 3 + adapter config, chunk warning limit
│   └── tailwind.config.js
├── docker-compose.yml             # Canonical Compose file (repo root)
├── docker/Dockerfile.api, Dockerfile.web
├── .env, .env.example
├── README.md
└── scripts/                       # GIFT banks, seed SQL, generators/importers, deploy.sh
```

---

## Build & Run Commands

### Backend (Go)

```bash
cd backend
go build ./cmd/server          # Build binary
go test ./...                  # Run tests (auth, handlers, middleware, hpc, question_import)
go vet ./...                   # Lint (also run in CI)
```

### Frontend (SvelteKit)

```bash
cd frontend
npm install
npm run dev                    # Dev server (Vite, port 5173)
npm run build                  # Production build → build/
npm run check                  # svelte-check (TypeScript)
npm run lint                   # Prettier check
npm test -- --run              # Vitest (single run; unit tests live in src/lib/utils)
```

`svelte-check` passes with 0 errors and 0 warnings. `npm run build` runs `svelte-kit sync` first so the generated tsconfig exists.

### Docker

```bash
docker compose build api web   # Build containers
docker compose up -d api web   # Start services
docker compose exec api /server seed  # Seed database
```

### Database (direct access)

```bash
# Pipe SQL to psql via Docker
Get-Content file.sql | docker compose exec -T db psql -U pragati -d pragati
```

---

## Backend Conventions

### Handler Pattern

Every handler file follows this pattern:

```go
type FooHandler struct {
    db *pgxpool.Pool
}

func NewFooHandler(db *pgxpool.Pool) *FooHandler {
    return &FooHandler{db: db}
}

func (h *FooHandler) List(w http.ResponseWriter, r *http.Request) {
    // Parse query params with r.URL.Query().Get("key")
    // Query database with h.db.Query/QueryRow
    // Respond with respond(w, http.StatusOK, data)
}
```

**Response helpers** (in `handlers/respond.go` or similar):
- `respond(w, status, data)` — wraps in `{ data: ..., meta: ..., error: null }`
- `respondError(w, status, code, message)` — wraps in `{ data: null, error: { code, message } }`

### Route Definitions

All routes defined in `handlers/routes.go`. Pattern:

```go
r.Route("/foo", func(r chi.Router) {
    r.Use(roleMw.Authenticate)
    r.Get("/", h.List)                                    // any authenticated
    r.Post("/", roleMw.RequireRole("admin")(http.HandlerFunc(h.Create)))  // role-restricted
})
```

### Middleware

- `roleMw.Authenticate` — extracts JWT, sets user info in context
- `roleMw.RequireRole("admin", "principal")` — RBAC gate
- `middleware.NewRateLimiter(10, time.Minute)` — 10 req/min for login endpoints

### Database

- Auto-migration on startup: reads `*.up.sql` from `migrations/`, tracks in `schema_migrations`
- UUIDs everywhere (pgcrypto `gen_random_uuid()`)
- Soft deletes: `deleted_at TIMESTAMPTZ` with partial indexes `WHERE deleted_at IS NULL`
- JSONB columns for flexible data (HPC configs, question options, assessment chapters)
- Academic year scoping: most tables have `academic_year_id` FK

### Auth

Three login methods:
1. `POST /api/v1/auth/login` — email + password (admin/staff)
2. `POST /api/v1/auth/staff-login` — mobile + password (staff)
3. `POST /api/v1/auth/student-login` — SATS number + DOB (students, passwordless)

JWT claims: `user_id`, `school_id`, `role`, `email`, `sats_number`, `token_type`, `permissions`. Access tokens expire in 15m, refresh tokens in 7 days.

### Question Import (GIFT)

`services/question_import/gift.go` is a state-machine parser:
- Math zones `\(...\)` / `\[...\]` are opaque (no GIFT escaping inside)
- `\ce{}` for chemistry (KaTeX mhchem)
- Metadata parsed: `::title::`, `{#marks}`, `[difficulty:easy|medium|hard]`, `[chapter:Name]`, `[tags:a,b]`
- MCQ: `=correct` / `~wrong` markers
- Tests: `go test ./internal/services/question_import/ -v`

---

## Frontend Conventions

### Svelte 5 Runes

All components use Svelte 5 runes (NOT traditional stores):

```svelte
<script lang="ts">
  let { prop1, prop2 = 'default' }: { prop1: string; prop2?: string } = $props();
  let internal = $state(initial);
  let derived = $derived(expression);
  $effect(() => { /* side effects */ });
</script>
```

State files use `.svelte.ts` extension (e.g., `auth.svelte.ts`, `client.svelte.ts`).

### SvelteKit 3 setup

- Project config lives in `frontend/vite.config.ts` via `sveltekit({ adapter: ... })`; `svelte.config.js` no longer exists
- `tsconfig.json` extends `$app/tsconfig`
- Library imports use `#lib/...` (declared in `frontend/package.json` `imports`), not the removed `$lib` alias

### Component Library

Reusable components in `#lib/components/` (package subpath import declared in `frontend/package.json`):
- **Button** — variants: primary/secondary/danger/ghost, sizes: sm/md/lg, loading state
- **Select** — custom dropdown with portal, searchable, clearable
- **Pagination** — client-side pagination with ellipsis
- **SearchFilter** — debounced (300ms) search input
- **MathText** — KaTeX inline (`\(...\)`) + display (`\[...\]`) + mhchem

### API Client

```typescript
import { api, apiUrl } from '#lib/api/client.svelte';

// Standard call (auto-adds auth header, handles 401 refresh)
const res = await api<T>('GET', '/students');
const res = await api<T>('POST', '/students', { first_name: '...' });

// Direct URL (for file uploads/downloads)
const url = apiUrl('/uploads/signatures/abc.png');
```

Returns `{ data?: T; meta?: { pagination }; error?: { code; message } }`.

### Route Pages

| Route | Purpose |
|-------|---------|
| `/` | Redirect to `/login` or `/home` (students go to `/reports`) |
| `/login` | 3-tab login (student/staff/admin) |
| `/home` | Role dashboard: pending assessments, quick stats and shortcut tiles |
| `/students` | Full CRUD with search, pagination, CSV import |
| `/marks` | Tabulator grid for marks entry (paste, validate, batch save, Excel import) |
| `/questions` [+ `/create`, `/import`] | Question bank; GIFT/CSV import |
| `/quizzes` [+ `/create`, `/available`, `/[id]/edit`, `/take/[id]`, `/results/[attemptId]`] | Quiz lifecycle |
| `/reports` | Mark sheet (CCE register layout for classes 6–7), student report card, mentor report (print-ready) |
| `/hpc` [+ `/config`, `/assess`, `/entry/[student_id]`, `/lo-import`] | Holistic Progress Card (NEP 2020) |
| `/mentors` [+ `/roster`, `/dashboard`, `/attendance`, `/logs`] | Mentor-student management |
| `/certificates` [+ `/print/[id]`] | Certificate events, signatories, print |
| `/play` | Public quiz play (class/subject/topic, difficulty, leaderboard) |
| `/birds` [+ `/[code]`] | Bird catalog with IUCN badges (students/parents) |
| `/settings` | Admin: users, years, classes, subjects, categories |
| `/timetable` | Static class-wise + subject-wise views |

Removed/replaced pages: `/dashboard`, `/classes`, `/subjects`, `/assessments`, `/analytics` (assessment creation is folded into marks entry).

### Styling

- **Tailwind CSS 3** utility-first (no component library like shadcn)
- Custom CSS in `app.css` for fonts (Kannada: Noto Sans Kannada, code: JetBrains Mono)
- Print styles: `@media print` with `report-print` / `cert-print` class scoping
- Sidebar active state: longest-prefix-wins against registered nav hrefs (child routes are in-page tabs, so the parent stays active)

### Sidebar Navigation

Role-filtered via `item.roles.includes(effectiveRole)`. Active state uses longest-prefix matching against all nav hrefs — not naive `startsWith`.

---

## Database Schema (Key Entities)

### Core Relationships

```
School → Academic Year → Class → Section → Student
                     ↓
              Class ↔ Subject (many-to-many)
              Teacher ↔ Subject ↔ Class (many-to-many)

Assessment → Category (FA1-FA4, SA1-SA2) → Marks (per student)
             └─ SA1/SA2 Oral (classes 6-7, migration 020)
Question ↔ Quiz (many-to-many) → Attempt → Response

Mentor(User) ↔ Student (assignment) → Attendance, Logs (scoped by academic year)

Certificate Event → Certificate (per student), Signatories

Question bank → Play quiz → play_high_scores (leaderboard)
              → Map quiz  → map_places (categories/maps)
              → Team quiz → team_quizzes (public, custom team names)
```

### Seed Data

- Admin: `admin@pragati.edu` / `pragati123` (auto-created)
- 12 staff: pre-seeded via `seeds/staff.sql` (password: `pragati123`)
- Assessment categories: FA1(10%), FA2(10%), FA3(10%), FA4(10%), SA1(20%), SA2(20%)
- Default school ID: `00000000-0000-0000-0000-000000000001` (`DEFAULT_SCHOOL_ID`, fallback for public endpoints)
- Large question banks: GIFT files and generated `*_seed.sql` in `scripts/` (Kannada, English, Hindi, Maths, Science, Social Science, Computer Awareness, ICT levels 1–3, Karnataka GK, freedom movement, map places); generation/fix helpers are untracked developer tools

### CCE Grading

Classes 6–8: FA 4 × 30 raw → 40; SA 2 × 50 raw → 60; total 100. Classes 9–10: FA 4 × 50 raw → 20 (first language 25); SA raw → 80 (first language 75, out of 125); total 100. First language is detected by subject code `KAN`.

### HPC Proficiency Scale

1=Beginning, 2=Developing, 3=Proficient, 4=Advanced

---

## RBAC Summary

| Action | admin | principal | teacher | special_educator | student |
|--------|-------|-----------|---------|------------------|---------|
| User CRUD | ✓ | | | | |
| Student CRUD | ✓ | ✓ | ✓ | | |
| Student Delete | ✓ | | | | |
| Assessment CRUD | ✓ | ✓ | ✓ | | |
| Assessment Publish | ✓ | ✓ | | | |
| Marks Entry | ✓ | ✓ | ✓ | | |
| Question CRUD/Import | ✓ | | | | |
| Quiz CRUD/Publish | ✓ | | | | |
| Quiz Attempt | ✓ | ✓ | ✓ | ✓ | ✓ |
| HPC Config | ✓ | | | | |
| HPC Entry/Assess | ✓ | ✓ | ✓ | | |
| Mentor Assign | ✓ | | | | |
| Mentor Attendance/Logs | ✓ | ✓ | ✓ | ✓ | ✓ |
| Certificate CRUD | ✓ | | | | |
| Reports | ✓ | ✓ | ✓ | ✓ | ✓ |

Notes: `/play/*` and `/api/v1/team-quizzes/*` are intentionally public (no auth middleware) and fall back to `DEFAULT_SCHOOL_ID`; most mentor, marks-grid, report and HPC read endpoints are available to any authenticated user. Frontend nav is filtered by role in `frontend/src/lib/utils/nav.ts`.

---

## Deployment

### Production Server

App directory: `/opt/apps/pragati`. SSH access via Tailscale or direct. Use the root `docker-compose.yml` (the old `docker/docker-compose.yml` duplicate was removed). `scripts/deploy.sh` automates the pull/build/seed/health-check sequence.

```bash
# Build and deploy (from /opt/apps/pragati)
docker compose build api web
docker compose up -d api web

# Verify
curl http://localhost:5050/    # web → 200
curl http://localhost:9090/health  # api → {"status":"ok"}
```

### Port Mappings

| Service | Container | Host |
|---------|-----------|------|
| web (SvelteKit) | :3000 | **:5050** |
| api (Go) | :9090 | **:9090** |
| db (PostgreSQL) | :5432 | :5432 |
| redis | :6379 | :6379 |

### CI

GitHub Actions (`.github/workflows/ci.yml`): runs on push/PR to `main`.
- Backend: `go vet` + `go build`
- Frontend: `npm ci` + `npm run build`

No CD pipeline — deployment is manual via scripts or SSH.

---

## Key Files Reference

| File | Purpose |
|------|---------|
| `backend/internal/handlers/routes.go` | All API routes + RBAC |
| `backend/internal/database/db.go` | pgx pool + auto-migration |
| `backend/internal/auth/jwt.go` | JWT + password hashing |
| `backend/internal/cce/cce.go` | CCE grading logic |
| `backend/internal/services/question_import/gift.go` | GIFT parser (math-aware) |
| `backend/internal/models/*.go` | All Go structs |
| `backend/migrations/*.sql` | Database schema |
| `frontend/src/lib/api/client.svelte.ts` | API client |
| `frontend/src/lib/stores/auth.svelte.ts` | Auth state |
| `frontend/src/lib/types/index.ts` | TypeScript interfaces |
| `frontend/src/lib/utils/nav.ts` | Role-filtered nav + active-state logic |
| `frontend/src/lib/components/MathText.svelte` | KaTeX rendering |
| `README.md` | User-facing setup/feature overview |
| `frontend/src/routes/+layout.svelte` | Root layout (auth gate, sidebar) |
| `docker-compose.yml` | Service orchestration |
| `.env.example` | Environment variable template |

---

## Gotchas & Notes

1. **Soft deletes everywhere** — queries must filter `WHERE deleted_at IS NULL` (partial indexes handle this, but raw SQL needs it)
2. **Academic year scoping** — most data is scoped to `academic_year_id`; always filter by current year
3. **UUIDs, not integers** — all primary keys are UUIDs (`gen_random_uuid()`)
4. **JSONB for flexibility** — HPC configs, question options, assessment chapters all use JSONB columns
5. **quiz_attempts.user_id FK dropped** — migration 007 intentionally drops this FK because attempts can reference either `users` or `students`
6. **KaTeX requires `\(...\)` / `\[...\]` delimiters** — NOT `$...$` or `$$...$$`. No escaping of `~` `=` `{` `}` inside math zones
7. **Copy button on HTTP** — clipboard API unavailable on plain HTTP; uses `execCommand('copy')` fallback
8. **`svelte-check` is clean** after the Kit 3 migration; dependencies are updated with `npm audit` at 0 vulnerabilities
9. **Git push may fail if GitHub unreachable** — use `git bundle` + plink stdin transfer as fallback
10. **Sidebar active state** — uses longest-prefix-wins, not naive `startsWith`; currently all nav items are top-level (child routes are in-page tabs), so parent items stay active on child pages — the longer-href check is defensive
11. **API base is hardcoded in `client.svelte.ts`** — `VITE_API_URL` is unused and was removed from Compose/Dockerfile; browser uses `http://{hostname}:9090`, SSR uses `http://api:9090`. Do not reintroduce the stale `http://api:5050` value.
12. **Question and quiz CRUD are admin-only** in `routes.go`; `/play/*` and `/team-quizzes/*` are public by design with `DEFAULT_SCHOOL_ID` fallback.
13. **`deploy.mjs` reads SSH credentials from the environment** — `DEPLOY_PASSWORD` is required; `DEPLOY_HOST` / `DEPLOY_USER` default to the current server. On Windows, `scripts/save-deploy-password.ps1` stores it DPAPI-encrypted at `~/.pragati/deploy.pwd` and `scripts/deploy.ps1` loads it before calling `deploy.mjs` (pass `--check` for a read-only SSH/server check). The old hard-coded password is still in git history, so rotate it and re-run the save script.
14. **Frontend tests** live in `frontend/src/lib/utils/*.test.ts`; use `npm test -- --run` for a single non-interactive run (`node_modules` is already installed locally).
