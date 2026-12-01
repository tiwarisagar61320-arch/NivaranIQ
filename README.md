# NivaranIQ

**Tagline:** *"From recurring complaints to permanent solutions."*

NivaranIQ is an AI-powered Grievance Root-Cause Intelligence and Repeat-Complaint Prevention Platform dedicated to municipal water supply services in Bhopal, Madhya Pradesh, India.

---

## Architecture Overview

NivaranIQ includes two complementary backend runtime paths:
1. **Zero-Config Live Full-Stack Runtime (Default on Port 3000 via `server.ts`)**:
   - **Frontend**: React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui (Radix primitives), Lucide icons, Recharts.
   - **Backend**: Node.js + Express + Zod validation + `bcryptjs` + JWT Bearer auth + `express-rate-limit` + explicit CORS allowlist.
   - **Database**: Embedded relational SQLite (`data/nivaraniq.db`) with 12 normalized tables, foreign keys, constraints, and 500 seeded synthetic Bhopal water-supply complaints.
   - **AI Engine**: Server-side TF-IDF vectorization with domain synonym canonicalization, L2-normalized cosine similarity clustering, per-complaint similarity matching (`/api/complaints/:id/similar`), temporal/spatial/asset evidence scoring, and optional Gemini (`gemini-4-hydrogen`) evidence-grounded engineering briefs.
2. **External Supabase PostgreSQL + Python FastAPI Stack (`/backend` & `/supabase`)**:
   - PostgreSQL DDL & Row-Level Security (RLS) policies in `supabase/migrations/001_initial_schema.sql`.
   - FastAPI + Pydantic + SQLAlchemy + PyJWT + Pandas/Scikit-learn TF-IDF clustering in `backend/app/main.py` and `backend/app/ai/clustering.py`.

---

## Quick Start (Local / Preview)

### 1. Run the Full-Stack Application (Frontend + Backend on Port 3000)
```bash
npm install
npm run dev
```
- **Local Frontend & Backend URL:** `http://localhost:3000` (API served under `http://localhost:3000/api/*`)
- **Production Build Check:** `npm run build` followed by `npm start`
- On first startup, `server/db.ts` initializes all 12 relational tables and `server/seed.ts` seeds **500 synthetic Bhopal water-supply complaints**, **24 simulated demo assets**, **10 Bhopal wards**, **4 municipal departments**, and runs the TF-IDF clustering engine.

### 2. Optional Environment Variables
Copy `.env.example` to `.env` if running outside AI Studio (never expose private secrets in `VITE_*` variables):
- `GEMINI_API_KEY`: Optional. Enables the **"Generate AI Brief"** button in AI Root-Cause Intelligence (`gemini-4-hydrogen`).
- `JWT_SECRET`: Recommended for production (min 16+ random chars). If omitted locally, an ephemeral cryptographic secret is generated in memory on startup.
- `APP_URL` / `CORS_ALLOWED_ORIGINS`: Comma-separated allowed browser origins for CORS (e.g. `https://nivaraniq.vercel.app`).

---

## Demo Accounts & Role-Based Access Control (RBAC)

All seeded demo accounts use password: **`Demo@NivaranIQ2026`** (one-click role selectors are shown on the Sign-In screen).

| Role | Email | Enforced Permissions |
| :--- | :--- | :--- |
| **Admin** | `admin@nivaraniq.demo` | Full access: manage user roles, departments, Bhopal wards, audit logs, AI clustering, and approvals. |
| **Officer** | `officer@nivaraniq.demo` | Departmental complaint triage, live TF-IDF similarity inspection, run clustering, verify/reject root causes, approve/assign corrective actions. |
| **Engineer** | `engineer@nivaraniq.demo` | Accesses only assigned inspection/repair tasks in Prevention Center, updates department assets, and posts field progress updates. |
| **Citizen** | `citizen@nivaraniq.demo` | Citizen Portal only: submit new water complaints, see ward pattern notices, and view personal complaint history & status updates. |

---

## End-to-End 7-Step Demo Flow

1. **Citizen Submits Complaint**: Sign in as `citizen@nivaraniq.demo` -> submit a water-supply grievance in Ward 37 (Kolar Road). The portal returns a tracking ID (`BPL-WTR-*`) and privacy-safe count of recent similar ward reports.
2. **Similar Complaint Detection**: Sign in as `officer@nivaraniq.demo` -> open **Complaints**, click the new grievance to view live **AI Similar Complaints (TF-IDF Cosine + Spatial Match)** with similarity percentages and shared tokens.
3. **Recurring Pattern Clustering**: Open **AI Root-Cause** and click **Run AI Pattern Analysis** to group similar complaints across Bhopal wards using TF-IDF + spatial/asset signals.
4. **Probable Common Cause & Evidence**: Inspect the cluster's probable cause hypothesis, quantitative & lexical evidence cards, alternative explanations, and correlation-vs-causation boundary, then click **Verify Cause**.
5. **Preventive Action Approval**: Click **Create Preventive Action**, then open **Prevention Center**, select an Engineer, and click **Approve & Assign Engineer**.
6. **Engineer Task Execution**: Sign in as `engineer@nivaraniq.demo` -> open **Prevention Center**, view the assigned task, and post field progress updates up to **Completed (100%)**.
7. **Repeat Complaint Impact Monitoring**: Open **Repeat Monitoring** to inspect live post-approval complaint windows alongside the 90-day synthetic intervention comparison.

---

## Supabase Setup Requirements

1. Create a free Supabase project at [supabase.com](https://supabase.com).
2. In the **Supabase SQL Editor**, paste and run `supabase/migrations/001_initial_schema.sql`. This creates all 12 PostgreSQL tables and enables least-privilege **Row Level Security (RLS)** policies across `profiles`, `complaints`, `complaint_events`, `corrective_actions`, `action_updates`, and `audit_logs`.
3. In **Authentication -> Providers**, ensure **Email** sign-in is enabled.
4. Collect your Supabase values from **Project Settings -> API & Database**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY` (safe for browser/client)
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side only — never expose to frontend)
   - `SUPABASE_JWT_SECRET` (server-side JWT verification)
   - `DATABASE_URL` (PostgreSQL connection string for SQLAlchemy)

---

## Deployment Instructions (Vercel, Render & Supabase)

### Option A: Deploy Full-Stack Node Runtime on Render
1. Push this repository to GitHub.
2. In **Render**, create a **New Web Service** connected to your repository.
3. Configure build & start commands:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
4. Set environment variables on Render:
   - `NODE_ENV=production`
   - `JWT_SECRET=<strong-32-byte-random-hex>`
   - `APP_URL=https://<your-render-service>.onrender.com`
   - `GEMINI_API_KEY=<optional-gemini-key>`

### Option B: Split Frontend (Vercel) + Python FastAPI Backend (Render) + Database (Supabase)
1. **Supabase (Database & Auth)**: Complete the Supabase Setup steps above.
2. **Render (Python FastAPI Backend)**:
   - Create a **New Web Service** on Render pointing to the `/backend` root directory.
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Environment Variables:** `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_JWT_SECRET`, `CORS_ALLOWED_ORIGINS=https://<your-vercel-domain>.vercel.app`, and optional `GEMINI_API_KEY`.
3. **Vercel (React + Vite Frontend)**:
   - Import the repository in **Vercel** with framework preset **Vite** (`npm run build`, output `dist`).
   - Add a `vercel.json` rewrite rule routing `/api/(.*)` to `https://<your-render-backend>.onrender.com/api/$1` (or set `VITE_API_BASE_URL` if calling directly).
   - Set only public client env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). **Never** put `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWT_SECRET`, `DATABASE_URL`, or `GEMINI_API_KEY` into Vercel `VITE_*` variables.

---

## Synthetic Data Notice
All 500 complaints, 24 infrastructure assets (`DEMO-PIPE-*`, `DEMO-PUMP-*`, `DEMO-TANK-*`), and ward metrics in the demo database are **synthetic demonstration records** created for evaluation and do not represent official Bhopal Municipal Corporation data.
