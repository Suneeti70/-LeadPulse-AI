# LeadPulse AI

**Predictive Lead Generation & Intent Scoring Engine for Finance and Real Estate**

LeadPulse AI manages leads, scores each lead's conversion intent (0–100) with a trained scikit-learn model, tracks lead activity, schedules follow-ups and groups leads into campaigns. All data is stored locally in SQLite and each user sees only their own records.

> Educational project. Scores are model probabilities learned from the UCI Bank Marketing dataset, not verified finance or real-estate approval decisions.

## Features

- **Auth** – signup / login with hashed passwords and server-side sessions
- **Overview** – live totals, Hot/Warm/Cold split, source, status and 7-day activity charts, recent activity
- **Lead Pipeline** – add, view, edit, delete, search, filter, sort, paginate, CSV import/export. New leads are scored by the ML model on save
- **AI Score Lab** – try the model on any set of inputs via `/api/predict`
- **Lead profile** – edit details and notes, re-score, see that lead's activity and follow-ups
- **AI Insights** – descriptive analytics from saved leads (conversion, distributions, follow-up health)
- **Activity Tracking** – stored events: lead created/updated/scored/status changed, campaign assignment, follow-ups
- **Follow-ups** – create, edit, complete, delete; pending / completed / overdue views linked to leads
- **Campaigns** – create, edit, delete campaigns; assign leads; per-campaign lead count, Hot/Warm/Cold mix, average score and conversion rate
- **Settings** – profile, password change, logout

Score bands (used everywhere): **Hot 75–100 · Warm 40–74 · Cold 0–39**

Not included: external integrations (Salesforce, HubSpot, Twilio, SMS/WhatsApp) and website click/dwell tracking.

## Tech stack

React + Vite · Tailwind CSS · Recharts · Lucide · Flask · SQLite · pandas · scikit-learn · joblib

## Run locally

Requires Node.js 18+ and Python 3.10+.

```bash
# 1. install (once)
pip install -r requirements.txt
npm install

# 2. terminal 1 – backend (http://127.0.0.1:5000)
python backend/app.py

# 3. terminal 2 – frontend (http://localhost:5173)
npm run dev
```

Open http://localhost:5173, create an account on **/signup**, then sign in. The database (`leadpulse.db`) is created/migrated automatically on backend start; existing data is kept.

## Suggested demo flow

1. **Overview** – note the live totals.
2. **Lead Pipeline → Add Lead** – fill the lead and the 15 AI inputs, click *Score & Save Lead*; the score and Hot/Warm/Cold badge are returned by the model.
3. Open the lead → edit details, change status, *Recalculate* score.
4. **AI Score Lab** – change inputs and compare scores.
5. **Insights** and **Activity** – see the new lead reflected.
6. **Follow-ups** – schedule a follow-up for the lead.
7. **Campaigns** – create a campaign, assign leads, review its performance.

## Machine learning

`leadpulse_model.joblib` is a scikit-learn pipeline (Random Forest) trained by `train_model.py` on `data/bank-full.csv` (target `y`, with `duration` dropped because it is unknown before contact). The intent score is `round(P(subscribe) × 100)`.

Model input (15 fields): `age, job, marital, education, default, balance, housing, loan, contact, day, month, campaign, pdays, previous, poutcome`. The backend validates all of them and returns HTTP 400 with a clear message when any is missing or invalid. Frontend forms and backend use the same structure (`src/features.js`).

## API

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/signup` `/login` `/logout` | Account session |
| GET | `/api/auth/me` | Current user |
| PATCH | `/api/auth/profile` · POST `/api/auth/password` | Settings |
| GET/POST | `/api/leads` | List / create (scores when `ml_features` sent) |
| GET/PATCH/DELETE | `/api/leads/<id>` | Detail / update / delete |
| POST | `/api/leads/<id>/rescore` | Re-run model on supplied features |
| POST | `/api/leads/import` | CSV/JSON import (scored only if all 15 feature columns exist) |
| POST | `/api/predict` | Stateless ML prediction |
| GET | `/api/search` · `/api/notifications` | Header search / follow-up alerts |
| GET | `/api/activity` · `/api/activities` | Activity events / 7-day counts |
| GET | `/api/insights` | Analytics |
| GET/POST | `/api/campaigns` | List with stats / create |
| PATCH/DELETE | `/api/campaigns/<id>` | Update / delete |
| GET/PUT | `/api/campaigns/<id>/leads` | Assignable leads / set assigned leads |
| GET/POST | `/api/followups` · PATCH/DELETE `/api/followups/<id>` | Follow-ups |

All routes except signup/login/logout require a signed-in session.

## Limitations

- The model is trained on bank-marketing subscription data, so scores indicate similarity to customers who subscribed to a term deposit, not property or loan outcomes.
- Leads imported from CSV without the 15 feature columns stay at score 0 until scored from the lead profile.
- No automatic email/SMS sending and no external CRM sync.


## Free deployment (Render + Neon)

This repository is configured as one Docker web service on Render Free. The React production build is served by Flask, and PostgreSQL is used when `DATABASE_URL` is set. Local development continues to use SQLite when `DATABASE_URL` is absent.

1. Create/use a Neon PostgreSQL project and copy its **pooled** connection string. Keep the password private.
2. Push this project to GitHub (do not include `.env`, `backend/.flask_secret`, `*.db`, or local backups).
3. In Render, create a **Blueprint** from the repository. Confirm the web service plan says **Free** before applying.
4. In the Render service environment, set `DATABASE_URL` to the Neon connection string. Render generates `FLASK_SECRET_KEY` from `render.yaml`.
5. Deploy and check `/api/health`.

Free Render web services sleep after 15 minutes of inactivity and have an ephemeral filesystem. This app therefore stores application records in Neon, not local SQLite. The free Render service has 512 MB RAM; the ML model is loaded at process startup, so confirm the service stays healthy under its free memory limit. No paid disk or paid service is configured.
