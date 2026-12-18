# LeadPulse AI

**Predictive Lead Generation & Intent Scoring Engine for Finance and Real Estate**

LeadPulse AI is a full-stack web application that helps users manage leads, estimate conversion intent with a trained machine-learning model, track lead activity, schedule follow-ups, and organize leads into campaigns.

> **Educational project:** The intent scores are model probabilities learned from the UCI Bank Marketing dataset. They are not verified finance, loan-approval, or real-estate outcome predictions.

## Live application

- **Live Demo:** https://leadpulse-ai-gr05.onrender.com
- **Backend Health Check:** https://leadpulse-ai-gr05.onrender.com/api/health
- **Source Code:** https://github.com/Suneeti70/-LeadPulse-AI

The React frontend is built during the Docker deployment and served by the Flask application from the same Render service. The application uses Neon PostgreSQL in the deployed environment when `DATABASE_URL` is configured. Render's free service may take a little time to wake after inactivity.

## Features

- **Authentication** – signup and login with hashed passwords and server-side sessions
- **Overview Dashboard** – lead totals, Hot/Warm/Cold distribution, source and status charts, recent activity
- **Lead Pipeline** – add, view, edit, delete, search, filter, sort, paginate, and CSV import/export
- **ML Lead Scoring** – score new leads when the required model inputs are provided
- **AI Score Lab** – test model inputs through `/api/predict`
- **Lead Profiles** – edit details and notes, recalculate scores, and view activity and follow-ups
- **AI Insights** – descriptive analytics for saved leads and follow-up health
- **Activity Tracking** – records lead updates, scoring, status changes, campaign assignments, and follow-ups
- **Follow-ups** – create, edit, complete, and delete tasks linked to leads
- **Campaigns** – create and manage campaigns, assign leads, and review campaign-level statistics
- **Settings** – profile management, password change, and logout

Score bands: **Hot 75–100 · Warm 40–74 · Cold 0–39**

**Not included:** Salesforce/HubSpot CRM sync, Twilio, automatic SMS/WhatsApp sending, and website click/dwell tracking.

## Tech stack

- **Frontend:** React, Vite, Tailwind CSS, Recharts, Lucide
- **Backend:** Python, Flask
- **Machine Learning:** scikit-learn, pandas, joblib
- **Database:** SQLite for local development; Neon PostgreSQL for deployed use
- **Deployment:** Docker and Render

## Run locally

Requirements: Node.js 18+ and Python 3.10+.

```bash
# Install dependencies
pip install -r requirements.txt
npm install

# Terminal 1 – start the Flask backend
python backend/app.py

# Terminal 2 – start the Vite frontend
npm run dev
```

Open http://localhost:5173, create an account at `/signup`, and sign in. For local development, the backend uses SQLite and creates/migrates `leadpulse.db` automatically. Vite proxies `/api` requests to the local Flask backend.

## Suggested demo flow

1. Open the Overview dashboard and review the lead summary.
2. Go to Lead Pipeline and add a lead with the required 15 model inputs.
3. Open the lead profile, edit details, change its status, or recalculate its score.
4. Use AI Score Lab to compare model outputs for different inputs.
5. Review the updated Insights and Activity pages.
6. Create a follow-up task for a lead.
7. Create a campaign, assign leads, and review its statistics.

## Machine learning

`leadpulse_model.joblib` is a scikit-learn Random Forest pipeline trained by `train_model.py` on the UCI Bank Marketing dataset (`data/bank-full.csv`). The target is `y`; the `duration` field is excluded because it is not known before contact.

The intent score is calculated as:

```
intent_score = round(P(subscribe) * 100)
```

The model uses 15 input fields: `age, job, marital, education, default, balance, housing, loan, contact, day, month, campaign, pdays, previous, poutcome`.

The score represents similarity to customers who subscribed to a term deposit in the training dataset. It should be interpreted as an educational lead-intent estimate, not as a direct prediction of whether someone will take a loan or purchase property.

## API

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/signup`, `/login`, `/logout` | Account session |
| GET | `/api/auth/me` | Current user |
| PATCH | `/api/auth/profile` | Profile settings |
| POST | `/api/auth/password` | Change password |
| GET/POST | `/api/leads` | List and create leads |
| GET/PATCH/DELETE | `/api/leads/<id>` | Read, update, and delete a lead |
| POST | `/api/leads/<id>/rescore` | Re-run the model for a lead |
| POST | `/api/leads/import` | Import leads |
| POST | `/api/predict` | Stateless ML prediction |
| GET | `/api/search`, `/api/notifications` | Search and follow-up alerts |
| GET | `/api/activity`, `/api/activities` | Activity events and activity counts |
| GET | `/api/insights` | Analytics |
| GET/POST | `/api/campaigns` | List and create campaigns |
| PATCH/DELETE | `/api/campaigns/<id>` | Update and delete campaigns |
| GET/PUT | `/api/campaigns/<id>/leads` | View and assign campaign leads |
| GET/POST | `/api/followups` | List and create follow-ups |
| PATCH/DELETE | `/api/followups/<id>` | Update and delete follow-ups |
| GET | `/api/health` | Deployment health check |

All application routes other than signup, login, logout, and the health check require a signed-in session.

## Deployment (Render + Neon)

The repository includes a `Dockerfile` and `render.yaml` for a single Render web service. The Docker build creates the React production bundle, copies it into the Flask runtime, and Flask serves the frontend and API from the same public URL.

1. Create a Neon PostgreSQL project and copy its pooled connection string. Keep the password private.
2. Push the project to GitHub. Do not commit `.env`, `backend/.flask_secret`, database files, or local backups.
3. In Render, create a Blueprint from this repository and confirm the web service uses the **Free** plan before applying it.
4. Set `DATABASE_URL` in the Render service environment to the Neon connection string. The `render.yaml` configuration generates `FLASK_SECRET_KEY`.
5. Deploy and check `/api/health`. The health response should report `status: ok`, `model_loaded: true`, and `database: postgresql`.

Render's free web services can sleep after inactivity and use an ephemeral filesystem. Application records are therefore stored in Neon PostgreSQL in the deployed configuration, rather than relying on the local SQLite file. The service also has free-tier resource limits, so performance can vary.

## Limitations

- The model is trained on bank-marketing subscription data, not finance-loan or real-estate transaction outcomes.
- CSV-imported leads without all 15 model feature columns cannot receive a model-based score until the required inputs are provided.
- External CRM integrations and automatic email/SMS/WhatsApp delivery are not implemented.
