# Daily Expenses Tracker

A full-stack Daily Expenses Tracker with a Python Flask + SQLite backend, a mobile-first Vanilla HTML/CSS/JS web frontend, and an Android WebView app.

## Project Structure

- `backend/` — Python Flask + SQLite REST API
- `frontend/` — Mobile-first Web Frontend
- `android/` — Android Studio WebView project (bundles `frontend/` assets)

---

## Deploying to Render (Backend)

1. Push this repository to GitHub.
2. Create a new **Web Service** on [Render](https://render.com) connected to your repo.
3. Configure the service:
   - **Root Directory**: `backend`
   - **Runtime**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `gunicorn main:app`
4. Copy your live Render URL (e.g., `https://daily-expenses-api.onrender.com`).

---

## Deploying to Vercel (Frontend)

1. Before or after deploying, paste your Render URL into `DEFAULT_CLOUD_API_URL` at the top of `frontend/app.js` (and `android/app/src/main/assets/www/app.js`).
2. Create a new project on [Vercel](https://vercel.com) connected to your repo.
3. Configure the project:
   - **Root Directory**: `frontend`
   - **Framework Preset**: `Other` (no build command needed)
4. Deploy. You can also override the API URL anytime in the app using the `⚙️` Server Connection button.
