# LeadPulse AI — quick deployment guide

## What is prepared
- One Render Docker web service (Free plan) serves the React frontend and Flask API.
- Neon PostgreSQL is used for persistent app data when `DATABASE_URL` is configured.
- The existing trained model is compressed with joblib (joblib loads it transparently).
- Local SQLite databases, Flask secret files, `.git`, and local dependency folders are excluded from this package.

## 1. Put the project on GitHub
1. Download and extract this ZIP on your computer.
2. Open `https://github.com/Suneeti70/-LeadPulse-AI`.
3. Choose **Add file → Upload files**.
4. Upload the extracted project contents (not the ZIP itself), preserving the folder structure. The compressed model file is about 19 MB, below GitHub's 25 MB browser-upload limit.
5. Commit to `main`. Do not add any `.env`, `*.db`, or `backend/.flask_secret` files.

## 2. Deploy on Render
1. Open Render Dashboard → **New → Blueprint**.
2. Select `Suneeti70/-LeadPulse-AI` and branch `main`.
3. Confirm the service is named `leadpulse-ai` and the plan is **Free**. Do not select a paid plan, disk, or add-on.
4. Apply. Render will ask for `DATABASE_URL`; paste your Neon **pooled PostgreSQL connection string** in the Render environment prompt. Never paste it into GitHub or this chat.
5. Wait for the Docker build and deploy to finish.

## 3. Verify
Open `https://YOUR-RENDER-SERVICE.onrender.com/api/health`. It should return JSON with `status: ok`, `model_loaded: true`, and `database: postgresql`. Then open the service root URL and test signup/login, lead creation, and prediction.

## Free-tier cautions
- Render Free web services sleep after 15 minutes idle and have ephemeral filesystems; application records therefore belong in Neon, not local SQLite. The free instance has 512 MB RAM.
- Neon Free includes 100 CU-hours and 1 GB storage for this project. If a Neon quota is reached, compute suspends or writes that increase storage stop; it does not silently upgrade the project.
- Render free instances have 750 workspace instance-hours/month. Free bandwidth/build limits can suspend builds/services when exhausted if no payment method is on file; if a payment method is attached, review workspace spend controls before deploying.
- Do not upgrade anything or add a persistent disk.

## Important verification note
Python syntax and compressed-model loading/prediction were checked while preparing this package. A complete frontend production build and a live PostgreSQL/Render smoke test could not be run in this environment because outbound package-network access and account deployment authorization are unavailable. Do not describe the app as live until the Render health check and browser tests pass.
