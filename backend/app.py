from flask import Flask, request, jsonify, session, send_from_directory
from flask_cors import CORS
import pandas as pd
import joblib
from pathlib import Path
import sqlite3
import os
import json
import csv
import io
import warnings
from datetime import datetime, timedelta
from flask_bcrypt import Bcrypt
from functools import wraps
import secrets

try:
    import psycopg
    from psycopg.rows import dict_row
    from psycopg.errors import UniqueViolation as PgUniqueViolation
except ImportError:
    psycopg = None
    dict_row = None
    PgUniqueViolation = sqlite3.IntegrityError

warnings.filterwarnings("ignore", message="Trying to unpickle estimator")
try:
    from sklearn.exceptions import InconsistentVersionWarning
    warnings.filterwarnings("ignore", category=InconsistentVersionWarning)
except Exception:
    pass

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = Path(__file__).resolve().parent
MODEL_PATH = PROJECT_ROOT / "leadpulse_model.joblib"
DB_PATH = PROJECT_ROOT / "leadpulse.db"
DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
if os.environ.get("RENDER") and not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is required on Render. Set your Neon PostgreSQL connection string in the service environment.")
SECRET_FILE = BACKEND_DIR / ".flask_secret"


def load_secret_key():
    env_key = os.environ.get("FLASK_SECRET_KEY", "").strip()
    if env_key:
        return env_key
    if SECRET_FILE.exists():
        stored = SECRET_FILE.read_text(encoding="utf-8").strip()
        if stored:
            return stored
    key = secrets.token_hex(32)
    SECRET_FILE.write_text(key, encoding="utf-8")
    return key


app = Flask(__name__, static_folder=None)
app.config["SECRET_KEY"] = load_secret_key()
app.config["SESSION_PERMANENT"] = False
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "Lax"
app.config["SESSION_COOKIE_SECURE"] = os.environ.get("SESSION_COOKIE_SECURE", "true" if os.environ.get("RENDER") else "false").lower() == "true"
bcrypt = Bcrypt(app)
CORS(
    app,
    supports_credentials=True,
    origins=os.environ.get("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(","),
)

MODEL_FEATURES = [
    "age", "job", "marital", "education", "default", "balance",
    "housing", "loan", "contact", "day", "month", "campaign",
    "pdays", "previous", "poutcome",
]
NUMERIC_FEATURES = {"age", "balance", "day", "campaign", "pdays", "previous"}

model = None
MODEL_LOAD_ERROR = ""
try:
    model = joblib.load(MODEL_PATH)
    if hasattr(model, "feature_names_in_"):
        MODEL_FEATURES = [str(name) for name in model.feature_names_in_]
    classifier = getattr(model, "named_steps", {}).get("classifier")
    if classifier is not None and hasattr(classifier, "n_jobs"):
        classifier.n_jobs = 1
except Exception as error:
    MODEL_LOAD_ERROR = str(error)
    app.logger.exception("Could not load the trained model")

ALLOWED_STATUSES = (
    "New", "Contacted", "Interested", "Converted", "Not Interested"
)
ALLOWED_CATEGORIES = ("Hot", "Warm", "Cold")
ALLOWED_FOLLOWUP_STATUSES = ("Pending", "Completed")


class CompatRow(dict):
    def __getitem__(self, key):
        if isinstance(key, int):
            return tuple(self.values())[key]
        return super().__getitem__(key)


class PostgresCursor:
    def __init__(self, cursor):
        self._cursor = cursor
        self.lastrowid = None

    def fetchone(self):
        row = self._cursor.fetchone()
        return CompatRow(row) if row is not None else None

    def fetchall(self):
        return [CompatRow(row) for row in self._cursor.fetchall()]

    def __iter__(self):
        return iter(self._cursor)


class PostgresConnection:
    """Small SQLite-compatible adapter for the existing parameterized SQL."""
    def __init__(self, connection):
        self._connection = connection

    def __enter__(self):
        self._connection.__enter__()
        return self

    def __exit__(self, exc_type, exc, tb):
        return self._connection.__exit__(exc_type, exc, tb)

    def execute(self, sql, params=()):
        import re
        sql = sql.strip()
        pragma = re.fullmatch(r"PRAGMA\s+table_info\((\w+)\)", sql, re.I)
        if pragma:
            cursor = self._connection.execute(
                "SELECT column_name AS name FROM information_schema.columns "
                "WHERE table_schema = current_schema() AND table_name = %s ORDER BY ordinal_position",
                (pragma.group(1),),
            )
            return PostgresCursor(cursor)
        sql = re.sub(r"INTEGER\s+PRIMARY\s+KEY\s+AUTOINCREMENT", "BIGSERIAL PRIMARY KEY", sql, flags=re.I)
        sql = re.sub(r"INTEGER\s+PRIMARY\s+KEY", "BIGSERIAL PRIMARY KEY", sql, flags=re.I)
        sql = re.sub(r"\b(user_id|lead_id|campaign_id)\s+INTEGER\b", r"\1 BIGINT", sql, flags=re.I)
        sql = sql.replace("?", "%s")
        sql = re.sub(r"date\(([^)]+)\)", r"CAST(\1 AS DATE)", sql, flags=re.I)
        needs_id = bool(re.match(r"INSERT\s+INTO\s+(users|leads|campaigns|followups)\b", sql, re.I))
        if needs_id and "RETURNING" not in sql.upper():
            sql = sql.rstrip().rstrip(";") + " RETURNING id"
        cursor = self._connection.execute(sql, params)
        wrapped = PostgresCursor(cursor)
        if needs_id:
            row = cursor.fetchone()
            wrapped.lastrowid = row["id"] if row else None
        return wrapped


def get_db_connection():
    if DATABASE_URL:
        if psycopg is None:
            raise RuntimeError("PostgreSQL driver is missing. Install requirements.txt.")
        return PostgresConnection(psycopg.connect(DATABASE_URL, row_factory=dict_row))
    connection = sqlite3.connect(DB_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def now_iso():
    return datetime.now().astimezone().isoformat(timespec="seconds")


def today_iso():
    return datetime.now().date().isoformat()


def category_from_score(score):
    if score >= 75:
        return "Hot"
    if score >= 40:
        return "Warm"
    return "Cold"


def valid_email(value):
    value = str(value or "").strip().lower()
    return "@" in value and "." in value.split("@")[-1]


def record_activity(connection, lead_id, activity_type, details=""):
    connection.execute(
        """
        INSERT INTO lead_activities
        (lead_id, activity_type, details, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (lead_id, activity_type, details, now_iso()),
    )


def ensure_column(connection, table, column, definition):
    columns = connection.execute(f"PRAGMA table_info({table})").fetchall()
    names = [item["name"] for item in columns]
    if column not in names:
        connection.execute(f"ALTER TABLE {table} ADD COLUMN {column} {definition}")


def owned_lead(connection, lead_id, user_id):
    return connection.execute(
        "SELECT * FROM leads WHERE id = ? AND user_id = ?",
        (lead_id, user_id),
    ).fetchone()


def parse_ml_features(raw):
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str) and raw.strip():
        try:
            parsed = json.loads(raw)
            return parsed if isinstance(parsed, dict) else {}
        except json.JSONDecodeError:
            return {}
    return {}


def serialize_lead(row):
    data = dict(row)
    data["ml_features"] = parse_ml_features(data.get("ml_features"))
    return data


def init_db():
    with get_db_connection() as connection:
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS leads (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER REFERENCES users(id),
                name TEXT NOT NULL,
                email TEXT NOT NULL,
                source TEXT NOT NULL,
                budget TEXT NOT NULL,
                score INTEGER NOT NULL DEFAULT 0,
                category TEXT NOT NULL DEFAULT 'Cold',
                status TEXT NOT NULL DEFAULT 'New',
                last_activity TEXT NOT NULL,
                created TEXT NOT NULL,
                notes TEXT DEFAULT '',
                ml_features TEXT DEFAULT '{}'
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS lead_activities (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lead_id INTEGER NOT NULL,
                activity_type TEXT NOT NULL,
                details TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (lead_id) REFERENCES leads(id)
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS followups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lead_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                due_date TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'Pending',
                notes TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                completed_at TEXT DEFAULT '',
                FOREIGN KEY (lead_id) REFERENCES leads(id)
            )
            """
        )
        connection.execute(
            """
            CREATE TABLE IF NOT EXISTS campaigns (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id),
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                channel TEXT NOT NULL DEFAULT 'Email',
                status TEXT NOT NULL DEFAULT 'Active',
                start_date TEXT DEFAULT '',
                end_date TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
            """
        )
        ensure_column(connection, "leads", "campaign_id", "INTEGER REFERENCES campaigns(id)")
        ensure_column(connection, "leads", "user_id", "INTEGER REFERENCES users(id)")
        ensure_column(connection, "leads", "notes", "TEXT DEFAULT ''")
        ensure_column(connection, "leads", "ml_features", "TEXT DEFAULT '{}'")
        connection.execute(
            """
            UPDATE leads
            SET user_id = 1
            WHERE user_id IS NULL
            """
        )


init_db()


def login_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({"error": "Please log in first."}), 401
        return function(*args, **kwargs)
    return wrapper


def prepare_features(data):
    if not isinstance(data, dict):
        raise ValueError("Send model features as a JSON object.")
    missing = [name for name in MODEL_FEATURES if name not in data]
    if missing:
        raise ValueError("Missing required fields: " + ", ".join(missing))
    prepared = {}
    for name in MODEL_FEATURES:
        value = data[name]
        if name in NUMERIC_FEATURES:
            if value in ("", None):
                raise ValueError(f"{name} must be a number.")
            prepared[name] = float(value) if name == "balance" else int(float(value))
        else:
            prepared[name] = str(value).strip()
            if not prepared[name]:
                raise ValueError(f"{name} is required.")
    return prepared


def run_prediction(feature_data):
    if model is None:
        raise RuntimeError(
            MODEL_LOAD_ERROR or "The trained model file could not be loaded."
        )
    prepared = prepare_features(feature_data)
    input_df = pd.DataFrame([{name: prepared[name] for name in MODEL_FEATURES}])
    probability = float(model.predict_proba(input_df)[0][1])
    score = int(round(probability * 100))
    predicted = model.predict(input_df)[0]
    return {
        "intent_score": score,
        "probability": round(probability, 4),
        "category": category_from_score(score),
        "predicted_subscription": "yes" if int(predicted) == 1 else "no",
        "features": prepared,
    }


def insert_lead_row(connection, user_id, item, activity_label="Lead Created"):
    name = str(item.get("name") or "").strip()
    email = str(item.get("email") or "").strip()
    source = str(item.get("source") or "").strip()
    budget = str(item.get("budget") or "").strip()
    if not all([name, email, source, budget]):
        return None, "Please provide name, email, source, and budget."
    if not valid_email(email):
        return None, "Enter a valid email address."

    existing = connection.execute(
        "SELECT id FROM leads WHERE user_id = ? AND lower(email) = lower(?)",
        (user_id, email),
    ).fetchone()
    if existing:
        return None, "A lead with this email already exists."

    try:
        score = int(item.get("score", 0))
    except (TypeError, ValueError):
        score = 0
    score = max(0, min(100, score))
    category = item.get("category") or category_from_score(score)
    if category not in ALLOWED_CATEGORIES:
        category = category_from_score(score)
    status = item.get("status") or "New"
    if status not in ALLOWED_STATUSES:
        status = "New"
    created_value = str(item.get("created") or today_iso())[:10]
    notes = str(item.get("notes") or "")
    features = parse_ml_features(item.get("ml_features"))
    scored = False
    if features:
        try:
            prediction = run_prediction(features)
        except ValueError as error:
            return None, str(error)
        except RuntimeError as error:
            return None, str(error)
        score = prediction["intent_score"]
        category = prediction["category"]
        features = prediction["features"]
        scored = True
    timestamp = now_iso()
    cursor = connection.execute(
        """
        INSERT INTO leads (
            name, email, source, budget, score, category, status,
            last_activity, created, notes, user_id, ml_features
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            name, email, source, budget, score, category, status,
            timestamp, created_value, notes, user_id, json.dumps(features),
        ),
    )
    record_activity(connection, cursor.lastrowid, activity_label, f"Lead added with status {status}")
    if scored:
        record_activity(connection, cursor.lastrowid, "Lead Scored", f"Intent score {score} ({category})")
    row = connection.execute(
        "SELECT * FROM leads WHERE id = ?", (cursor.lastrowid,)
    ).fetchone()
    return serialize_lead(row), None


@app.route("/api/auth/signup", methods=["POST"])
def signup():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password", "")

    if not name or not email or not isinstance(password, str):
        return jsonify({"error": "Name, email and password are required."}), 400
    if not valid_email(email):
        return jsonify({"error": "Enter a valid email address."}), 400
    if len(password) < 8:
        return jsonify({"error": "Password must be at least 8 characters."}), 400

    password_hash = bcrypt.generate_password_hash(password).decode("utf-8")
    try:
        with get_db_connection() as connection:
            cursor = connection.execute(
                """
                INSERT INTO users (name, email, password_hash, created_at)
                VALUES (?, ?, ?, ?)
                """,
                (name, email, password_hash, now_iso()),
            )
            user_id = cursor.lastrowid
        session.clear()
        session["user_id"] = user_id
        session["user_name"] = name
        return jsonify({
            "message": "Account created successfully.",
            "user": {"id": user_id, "name": name, "email": email},
        }), 201
    except (sqlite3.IntegrityError, PgUniqueViolation):
        return jsonify({"error": "An account with this email already exists."}), 409
    except Exception:
        app.logger.exception("Signup failed")
        return jsonify({"error": "Could not create account."}), 500


@app.route("/api/auth/login", methods=["POST"])
def login():
    data = request.get_json(silent=True) or {}
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password", "")
    if not email or not isinstance(password, str) or not password:
        return jsonify({"error": "Email and password are required."}), 400

    with get_db_connection() as connection:
        user = connection.execute(
            "SELECT * FROM users WHERE email = ?", (email,)
        ).fetchone()

    if user is None or not bcrypt.check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Invalid email or password."}), 401

    session.clear()
    session["user_id"] = user["id"]
    session["user_name"] = user["name"]
    return jsonify({
        "message": "Login successful.",
        "user": {"id": user["id"], "name": user["name"], "email": user["email"]},
    }), 200


@app.route("/api/auth/me", methods=["GET"])
@login_required
def current_user():
    with get_db_connection() as connection:
        user = connection.execute(
            "SELECT id, name, email, created_at FROM users WHERE id = ?",
            (session["user_id"],),
        ).fetchone()
    if user is None:
        session.clear()
        return jsonify({"error": "User account not found."}), 401
    return jsonify({"user": dict(user)}), 200


@app.route("/api/auth/profile", methods=["PATCH"])
@login_required
def update_profile():
    data = request.get_json(silent=True) or {}
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    if not name or not email:
        return jsonify({"error": "Name and email are required."}), 400
    if not valid_email(email):
        return jsonify({"error": "Enter a valid email address."}), 400
    try:
        with get_db_connection() as connection:
            connection.execute(
                "UPDATE users SET name = ?, email = ? WHERE id = ?",
                (name, email, session["user_id"]),
            )
            user = connection.execute(
                "SELECT id, name, email, created_at FROM users WHERE id = ?",
                (session["user_id"],),
            ).fetchone()
        session["user_name"] = name
        return jsonify({"message": "Profile updated.", "user": dict(user)}), 200
    except (sqlite3.IntegrityError, PgUniqueViolation):
        return jsonify({"error": "That email is already used by another account."}), 409
    except Exception:
        app.logger.exception("Profile update failed")
        return jsonify({"error": "Could not update profile."}), 500


@app.route("/api/auth/password", methods=["POST"])
@login_required
def change_password():
    data = request.get_json(silent=True) or {}
    current = data.get("current_password", "")
    new_password = data.get("new_password", "")
    if not isinstance(current, str) or not isinstance(new_password, str):
        return jsonify({"error": "Current and new passwords are required."}), 400
    if len(new_password) < 8:
        return jsonify({"error": "New password must be at least 8 characters."}), 400
    with get_db_connection() as connection:
        user = connection.execute(
            "SELECT * FROM users WHERE id = ?", (session["user_id"],)
        ).fetchone()
        if user is None:
            return jsonify({"error": "User account not found."}), 401
        if not bcrypt.check_password_hash(user["password_hash"], current):
            return jsonify({"error": "Current password is incorrect."}), 400
        password_hash = bcrypt.generate_password_hash(new_password).decode("utf-8")
        connection.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (password_hash, session["user_id"]),
        )
    return jsonify({"message": "Password updated successfully."}), 200


@app.route("/api/auth/logout", methods=["POST"])
def logout():
    session.clear()
    return jsonify({"message": "Logged out successfully."}), 200


@app.route("/api/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "model_loaded": model is not None, "database": "postgresql" if DATABASE_URL else "sqlite"})


@app.route("/", defaults={"path": ""})
@app.route("/<path:path>")
def home(path):
    # Serve the built React application and support client-side routes.
    dist_dir = PROJECT_ROOT / "dist"
    requested = dist_dir / path
    if path.startswith("api/"):
        return jsonify({"error": "API endpoint not found."}), 404
    if path and requested.is_file():
        return send_from_directory(dist_dir, path)
    if (dist_dir / "index.html").exists():
        return send_from_directory(dist_dir, "index.html")
    return jsonify({"message": "LeadPulse AI API is running. Build the frontend to serve the web app.", "model_loaded": model is not None}), 200


@app.route("/api/leads", methods=["GET"])
@login_required
def get_leads():
    user_id = session["user_id"]
    query = str(request.args.get("q") or "").strip().lower()
    with get_db_connection() as connection:
        rows = connection.execute(
            """
            SELECT *
            FROM leads
            WHERE user_id = ?
            ORDER BY id DESC
            """,
            (user_id,),
        ).fetchall()
    leads = [serialize_lead(row) for row in rows]
    if query:
        leads = [
            lead for lead in leads
            if query in str(lead.get("name", "")).lower()
            or query in str(lead.get("email", "")).lower()
            or query in str(lead.get("source", "")).lower()
            or query in str(lead.get("status", "")).lower()
            or query in str(lead.get("category", "")).lower()
        ]
    return jsonify(leads)


@app.route("/api/search", methods=["GET"])
@login_required
def global_search():
    query = str(request.args.get("q") or "").strip()
    if len(query) < 2:
        return jsonify({"leads": [], "followups": []})
    like = f"%{query.lower()}%"
    user_id = session["user_id"]
    with get_db_connection() as connection:
        leads = connection.execute(
            """
            SELECT id, name, email, source, category, status, score
            FROM leads
            WHERE user_id = ?
              AND (
                lower(name) LIKE ?
                OR lower(email) LIKE ?
                OR lower(source) LIKE ?
                OR lower(status) LIKE ?
              )
            ORDER BY id DESC
            LIMIT 8
            """,
            (user_id, like, like, like, like),
        ).fetchall()
        followups = connection.execute(
            """
            SELECT f.id, f.title, f.due_date, f.status, l.id AS lead_id, l.name AS lead_name
            FROM followups f
            JOIN leads l ON l.id = f.lead_id
            WHERE l.user_id = ?
              AND (lower(f.title) LIKE ? OR lower(l.name) LIKE ?)
            ORDER BY f.due_date ASC
            LIMIT 5
            """,
            (user_id, like, like),
        ).fetchall()
    return jsonify({
        "leads": [dict(row) for row in leads],
        "followups": [dict(row) for row in followups],
    })


@app.route("/api/leads/import", methods=["POST"])
@login_required
def import_leads():
    data = request.get_json(silent=True) or {}
    items = data.get("leads") if isinstance(data, dict) else data
    csv_text = data.get("csv") if isinstance(data, dict) else None
    if csv_text:
        try:
            reader = csv.DictReader(io.StringIO(str(csv_text)))
            items = list(reader)
        except Exception:
            return jsonify({"error": "Could not parse the CSV file."}), 400
    if not isinstance(items, list):
        return jsonify({"error": "Send leads as a JSON array or CSV text."}), 400
    return _import_lead_items(items, "Lead Imported")


def _import_lead_items(data, activity_label):
    user_id = session["user_id"]
    imported = 0
    skipped = 0
    errors = []
    try:
        with get_db_connection() as connection:
            for index, item in enumerate(data, start=1):
                if not isinstance(item, dict):
                    skipped += 1
                    continue
                normalized = {
                    "name": item.get("name") or item.get("Name"),
                    "email": item.get("email") or item.get("Email"),
                    "source": item.get("source") or item.get("Source"),
                    "budget": item.get("budget") or item.get("Budget"),
                    # Imported scores are never trusted: leads are scored by the ML
                    # model when all model feature columns are present, else left unscored.
                    "score": 0,
                    "category": "Cold",
                    "ml_features": (
                        {name: item[name] for name in MODEL_FEATURES}
                        if all(item.get(name) not in (None, "") for name in MODEL_FEATURES)
                        else {}
                    ),
                    "status": item.get("status") or item.get("Status") or "New",
                    "notes": item.get("notes") or item.get("Notes") or "",
                    "created": item.get("created") or item.get("Created"),
                }
                lead, error = insert_lead_row(connection, user_id, normalized, activity_label)
                if lead:
                    imported += 1
                else:
                    skipped += 1
                    if error and "already exists" not in error:
                        errors.append(f"Row {index}: {error}")
        return jsonify({
            "message": "Lead import completed.",
            "imported": imported,
            "skipped": skipped,
            "errors": errors[:10],
        }), 200
    except Exception:
        app.logger.exception("Lead import failed")
        return jsonify({"error": "Could not import leads."}), 500


@app.route("/api/leads", methods=["POST"])
@login_required
def add_lead():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Send lead details as JSON."}), 400
    try:
        with get_db_connection() as connection:
            lead, error = insert_lead_row(connection, session["user_id"], data)
        if error:
            status = 409 if "already exists" in error else 400
            return jsonify({"error": error}), status
        return jsonify(lead), 201
    except Exception:
        app.logger.exception("Could not save lead")
        return jsonify({"error": "Could not save lead to the database."}), 500


@app.route("/api/leads/<int:lead_id>", methods=["GET"])
@login_required
def get_lead(lead_id):
    user_id = session["user_id"]
    with get_db_connection() as connection:
        lead = owned_lead(connection, lead_id, user_id)
        if lead is None:
            return jsonify({"error": "Lead not found."}), 404
        activities = connection.execute(
            """
            SELECT id, activity_type, details, created_at
            FROM lead_activities
            WHERE lead_id = ?
            ORDER BY created_at DESC, id DESC
            LIMIT 50
            """,
            (lead_id,),
        ).fetchall()
        followups = connection.execute(
            """
            SELECT id, title, due_date, status, notes, created_at, completed_at
            FROM followups
            WHERE lead_id = ?
            ORDER BY due_date ASC
            """,
            (lead_id,),
        ).fetchall()
    payload = serialize_lead(lead)
    payload["activities"] = [dict(row) for row in activities]
    payload["followups"] = [dict(row) for row in followups]
    return jsonify(payload), 200


@app.route("/api/leads/<int:lead_id>", methods=["PATCH"])
@login_required
def update_lead(lead_id):
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not data:
        return jsonify({"error": "Send fields to update as JSON."}), 400

    allowed = {
        "name", "email", "source", "budget", "status", "notes",
        "score", "category", "ml_features",
    }
    changes = {key: data[key] for key in allowed if key in data}
    if not changes:
        return jsonify({"error": "Nothing to update."}), 400

    if "name" in changes:
        changes["name"] = str(changes["name"]).strip()
        if not changes["name"]:
            return jsonify({"error": "Name cannot be empty."}), 400
    if "email" in changes:
        changes["email"] = str(changes["email"]).strip()
        if not valid_email(changes["email"]):
            return jsonify({"error": "Enter a valid email address."}), 400
    if "source" in changes:
        changes["source"] = str(changes["source"]).strip()
        if not changes["source"]:
            return jsonify({"error": "Source cannot be empty."}), 400
    if "budget" in changes:
        changes["budget"] = str(changes["budget"]).strip()
        if not changes["budget"]:
            return jsonify({"error": "Budget cannot be empty."}), 400
    if "status" in changes and changes["status"] not in ALLOWED_STATUSES:
        return jsonify({"error": "Invalid lead status."}), 400
    if "notes" in changes and not isinstance(changes["notes"], str):
        return jsonify({"error": "Notes must be text."}), 400
    if "score" in changes:
        try:
            score = int(changes["score"])
        except (TypeError, ValueError):
            return jsonify({"error": "Score must be between 0 and 100."}), 400
        if not 0 <= score <= 100:
            return jsonify({"error": "Score must be between 0 and 100."}), 400
        changes["score"] = score
        if "category" not in changes:
            changes["category"] = category_from_score(score)
    if "category" in changes and changes["category"] not in ALLOWED_CATEGORIES:
        return jsonify({"error": "Invalid lead category."}), 400
    if "ml_features" in changes:
        changes["ml_features"] = json.dumps(parse_ml_features(changes["ml_features"]))

    user_id = session["user_id"]
    timestamp = now_iso()
    with get_db_connection() as connection:
        existing = owned_lead(connection, lead_id, user_id)
        if existing is None:
            return jsonify({"error": "Lead not found."}), 404
        if "email" in changes:
            duplicate = connection.execute(
                """
                SELECT id FROM leads
                WHERE user_id = ? AND lower(email) = lower(?) AND id != ?
                """,
                (user_id, changes["email"], lead_id),
            ).fetchone()
            if duplicate:
                return jsonify({"error": "A lead with this email already exists."}), 409

        updates = []
        values = []
        for key, value in changes.items():
            current = existing[key] if key in existing.keys() else None
            if key == "ml_features":
                current = existing["ml_features"] or "{}"
            if str(value) == str(current if current is not None else ""):
                continue
            updates.append(f"{key} = ?")
            values.append(value if key != "notes" else value.strip())
            if key == "status":
                record_activity(connection, lead_id, "Status Changed", f'{existing["status"]} -> {value}')
            elif key == "notes":
                record_activity(connection, lead_id, "Notes Updated", "Lead notes were updated")
            elif key in ("score", "category"):
                record_activity(connection, lead_id, "Score Updated", f"Score set to {changes.get('score', existing['score'])}")
            elif key in ("name", "email", "source", "budget"):
                record_activity(connection, lead_id, "Lead Updated", f"{key} was updated")

        if updates:
            updates.append("last_activity = ?")
            values.append(timestamp)
            values.extend([lead_id, user_id])
            connection.execute(
                f"UPDATE leads SET {', '.join(updates)} WHERE id = ? AND user_id = ?",
                values,
            )

        row = owned_lead(connection, lead_id, user_id)
    return jsonify(serialize_lead(row)), 200


@app.route("/api/leads/<int:lead_id>", methods=["DELETE"])
@login_required
def delete_lead(lead_id):
    user_id = session["user_id"]
    with get_db_connection() as connection:
        existing = owned_lead(connection, lead_id, user_id)
        if existing is None:
            return jsonify({"error": "Lead not found."}), 404
        connection.execute("DELETE FROM followups WHERE lead_id = ?", (lead_id,))
        connection.execute("DELETE FROM lead_activities WHERE lead_id = ?", (lead_id,))
        connection.execute(
            "DELETE FROM leads WHERE id = ? AND user_id = ?",
            (lead_id, user_id),
        )
    return jsonify({"message": "Lead deleted."}), 200


@app.route("/api/leads/<int:lead_id>/rescore", methods=["POST"])
@login_required
def rescore_lead(lead_id):
    data = request.get_json(silent=True) or {}
    try:
        prediction = run_prediction(data)
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except Exception:
        app.logger.exception("Rescoring failed")
        return jsonify({"error": "Prediction failed. Check the backend terminal."}), 500

    user_id = session["user_id"]
    with get_db_connection() as connection:
        existing = owned_lead(connection, lead_id, user_id)
        if existing is None:
            return jsonify({"error": "Lead not found."}), 404
        connection.execute(
            """
            UPDATE leads
            SET score = ?, category = ?, ml_features = ?, last_activity = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                prediction["intent_score"],
                prediction["category"],
                json.dumps(prediction["features"]),
                now_iso(),
                lead_id,
                user_id,
            ),
        )
        record_activity(
            connection,
            lead_id,
            "Score Recalculated",
            f"Intent score {prediction['intent_score']} ({prediction['category']})",
        )
        row = owned_lead(connection, lead_id, user_id)
    payload = serialize_lead(row)
    payload["prediction"] = {
        "intent_score": prediction["intent_score"],
        "probability": prediction["probability"],
        "category": prediction["category"],
        "predicted_subscription": prediction["predicted_subscription"],
    }
    return jsonify(payload), 200


@app.route("/api/activity", methods=["GET"])
@login_required
def get_activity_events():
    try:
        limit = request.args.get("limit", default=100, type=int)
        limit = max(1, min(limit or 100, 500))
        lead_id = request.args.get("lead_id", type=int)
        user_id = session["user_id"]
        filters = ["l.user_id = ?"]
        params = [user_id]
        if lead_id:
            filters.append("a.lead_id = ?")
            params.append(lead_id)
        params.append(limit)
        with get_db_connection() as connection:
            rows = connection.execute(
                f"""
                SELECT a.id, a.lead_id, a.activity_type, a.details, a.created_at,
                       l.name AS lead_name, l.email AS lead_email
                FROM lead_activities AS a
                JOIN leads AS l ON l.id = a.lead_id
                WHERE {' AND '.join(filters)}
                ORDER BY a.created_at DESC, a.id DESC
                LIMIT ?
                """,
                params,
            ).fetchall()
        return jsonify([dict(row) for row in rows]), 200
    except (sqlite3.Error, psycopg.Error if psycopg else sqlite3.Error):
        app.logger.exception("Failed to retrieve activity history")
        return jsonify({"error": "Could not retrieve activity history."}), 500


@app.route("/api/activities", methods=["GET"])
@login_required
def get_activities():
    today = datetime.now().date()
    start_date = today - timedelta(days=6)
    with get_db_connection() as connection:
        rows = connection.execute(
            """
            SELECT SUBSTR(a.created_at, 1, 10) AS activity_date, COUNT(*) AS events
            FROM lead_activities AS a
            JOIN leads AS l ON l.id = a.lead_id
            WHERE l.user_id = ?
              AND SUBSTR(a.created_at, 1, 10) >= ?
              AND SUBSTR(a.created_at, 1, 10) <= ?
            GROUP BY SUBSTR(a.created_at, 1, 10)
            """,
            (session["user_id"], start_date.isoformat(), today.isoformat()),
        ).fetchall()
    counts = {row["activity_date"]: row["events"] for row in rows}
    result = []
    for offset in range(7):
        day = start_date + timedelta(days=offset)
        result.append({
            "day": day.strftime("%a"),
            "date": day.isoformat(),
            "events": counts.get(day.isoformat(), 0),
        })
    return jsonify(result)


@app.route("/api/insights", methods=["GET"])
@login_required
def get_insights():
    try:
        user_id = session["user_id"]
        with get_db_connection() as connection:
            rows = connection.execute(
                """
                SELECT score, category, status, source, created, last_activity
                FROM leads WHERE user_id = ?
                """,
                (user_id,),
            ).fetchall()
            followups = connection.execute(
                """
                SELECT f.status, f.due_date
                FROM followups f
                JOIN leads l ON l.id = f.lead_id
                WHERE l.user_id = ?
                """,
                (user_id,),
            ).fetchall()
        leads = [dict(row) for row in rows]
        total = len(leads)
        average_score = round(sum(int(row["score"] or 0) for row in leads) / total, 1) if total else 0
        hot_count = sum(1 for row in leads if row["category"] == "Hot")
        warm_count = sum(1 for row in leads if row["category"] == "Warm")
        cold_count = sum(1 for row in leads if row["category"] == "Cold")
        converted_count = sum(1 for row in leads if row["status"] == "Converted")
        today = datetime.now().date().isoformat()

        def counts_for(field, order=None):
            counts = {}
            for row in leads:
                value = row.get(field) or "Unknown"
                counts[value] = counts.get(value, 0) + 1
            if order:
                return [{"name": name, "value": counts.get(name, 0)} for name in order]
            return [
                {"name": name, "value": value}
                for name, value in sorted(counts.items(), key=lambda item: (-item[1], item[0]))
            ]

        source_counts = counts_for("source")
        monthly = {}
        for row in leads:
            month = str(row.get("created") or "")[:7] or "Unknown"
            monthly[month] = monthly.get(month, 0) + 1
        monthly_trend = [
            {"name": name, "value": monthly[name]}
            for name in sorted(monthly.keys())
        ]

        pending = [dict(item) for item in followups if item["status"] == "Pending"]
        overdue = sum(1 for item in pending if item["due_date"] < today)
        completed = sum(1 for item in followups if item["status"] == "Completed")

        source_conversion = []
        for item in source_counts:
            source_leads = [row for row in leads if (row.get("source") or "Unknown") == item["name"]]
            converted = sum(1 for row in source_leads if row["status"] == "Converted")
            source_conversion.append({
                "name": item["name"],
                "leads": len(source_leads),
                "converted": converted,
                "rate": round((converted / len(source_leads)) * 100, 1) if source_leads else 0,
            })
        best_source = max(source_conversion, key=lambda item: (item["rate"], item["leads"]), default=None)

        recommendations = []
        if total == 0:
            recommendations.append("Add leads to generate insights from your own data.")
        else:
            hot_new = sum(1 for row in leads if row["category"] == "Hot" and row["status"] in ("New", "Contacted"))
            if hot_new:
                recommendations.append(f"{hot_new} Hot lead(s) are still New or Contacted and should be followed up first.")
            if overdue:
                recommendations.append(f"{overdue} follow-up(s) are overdue.")
            if best_source and best_source["converted"] > 0:
                recommendations.append(
                    f"{best_source['name']} currently has the highest conversion rate at {best_source['rate']}%."
                )
            if converted_count == 0:
                recommendations.append("No leads are marked Converted yet. Update status as conversations progress.")
            cold_share = round((cold_count / total) * 100, 1)
            if cold_share >= 60:
                recommendations.append("Most saved leads are Cold. Recalculate scores with complete ML features where possible.")

        return jsonify({
            "total_leads": total,
            "average_score": average_score,
            "hot_leads": hot_count,
            "warm_leads": warm_count,
            "cold_leads": cold_count,
            "converted_leads": converted_count,
            "conversion_rate_percent": round((converted_count / total) * 100, 1) if total else 0,
            "category_distribution": counts_for("category", ["Hot", "Warm", "Cold"]),
            "status_distribution": counts_for("status", list(ALLOWED_STATUSES)),
            "source_distribution": source_counts,
            "source_conversion": source_conversion,
            "score_bands": [
                {"name": "High (75–100)", "value": sum(1 for row in leads if int(row["score"] or 0) >= 75)},
                {"name": "Medium (40–74)", "value": sum(1 for row in leads if 40 <= int(row["score"] or 0) < 75)},
                {"name": "Low (0–39)", "value": sum(1 for row in leads if int(row["score"] or 0) < 40)},
            ],
            "monthly_trend": monthly_trend,
            "top_source": source_counts[0]["name"] if source_counts else None,
            "followups": {
                "pending": len(pending),
                "completed": completed,
                "overdue": overdue,
            },
            "recommendations": recommendations,
            "model_evaluation": {
                "status": "not_evaluated",
                "message": "Predictive model accuracy has not been verified against a labelled holdout dataset in this application.",
            },
        })
    except Exception:
        app.logger.exception("Could not calculate insights")
        return jsonify({"error": "Could not calculate insights from saved leads."}), 500


CAMPAIGN_STATUSES = ("Draft", "Active", "Paused", "Completed")
CAMPAIGN_CHANNELS = ("Email", "Social Media", "Paid Ads", "Events", "Referral", "Other")


def campaign_payload(data, partial=False):
    """Validate campaign fields. Returns (clean_dict, error)."""
    clean = {}
    if "name" in data or not partial:
        name = str(data.get("name") or "").strip()
        if not name:
            return None, "Campaign name is required."
        if len(name) > 80:
            return None, "Campaign name must be 80 characters or fewer."
        clean["name"] = name
    if "description" in data:
        clean["description"] = str(data.get("description") or "").strip()[:500]
    if "channel" in data:
        if data["channel"] not in CAMPAIGN_CHANNELS:
            return None, "Invalid campaign channel."
        clean["channel"] = data["channel"]
    if "status" in data:
        if data["status"] not in CAMPAIGN_STATUSES:
            return None, "Invalid campaign status."
        clean["status"] = data["status"]
    for key in ("start_date", "end_date"):
        if key in data:
            value = str(data.get(key) or "").strip()
            if value:
                try:
                    datetime.strptime(value, "%Y-%m-%d")
                except ValueError:
                    return None, f"{key.replace('_', ' ').title()} must be YYYY-MM-DD."
            clean[key] = value
    start, end = clean.get("start_date"), clean.get("end_date")
    if start and end and end < start:
        return None, "End date cannot be before start date."
    return clean, None


def campaign_stats(connection, user_id, campaign_id=None):
    where = "user_id = ? AND campaign_id IS NOT NULL"
    params = [user_id]
    if campaign_id is not None:
        where = "user_id = ? AND campaign_id = ?"
        params.append(campaign_id)
    rows = connection.execute(
        f"""
        SELECT campaign_id,
               COUNT(*) AS total,
               SUM(CASE WHEN category = 'Hot' THEN 1 ELSE 0 END) AS hot,
               SUM(CASE WHEN category = 'Warm' THEN 1 ELSE 0 END) AS warm,
               SUM(CASE WHEN category = 'Cold' THEN 1 ELSE 0 END) AS cold,
               SUM(CASE WHEN status = 'Converted' THEN 1 ELSE 0 END) AS converted,
               ROUND(AVG(score), 1) AS avg_score
        FROM leads WHERE {where} GROUP BY campaign_id
        """,
        params,
    ).fetchall()
    return {row["campaign_id"]: dict(row) for row in rows}


def serialize_campaign(row, stats):
    item = dict(row)
    stat = stats.get(item["id"], {})
    total = stat.get("total") or 0
    converted = stat.get("converted") or 0
    item.update({
        "total": total,
        "hot": stat.get("hot") or 0,
        "warm": stat.get("warm") or 0,
        "cold": stat.get("cold") or 0,
        "converted": converted,
        "avg_score": stat.get("avg_score") or 0,
        "rate": round(converted / total * 100, 1) if total else 0,
    })
    return item


@app.route("/api/campaigns", methods=["GET"])
@login_required
def get_campaigns():
    user_id = session["user_id"]
    with get_db_connection() as connection:
        rows = connection.execute(
            "SELECT * FROM campaigns WHERE user_id = ? ORDER BY id DESC", (user_id,)
        ).fetchall()
        stats = campaign_stats(connection, user_id)
        unassigned = connection.execute(
            "SELECT COUNT(*) FROM leads WHERE user_id = ? AND campaign_id IS NULL", (user_id,)
        ).fetchone()[0]
    campaigns = [serialize_campaign(row, stats) for row in rows]
    total = sum(item["total"] for item in campaigns)
    converted = sum(item["converted"] for item in campaigns)
    return jsonify({
        "campaigns": campaigns,
        "assigned_leads": total,
        "unassigned_leads": unassigned,
        "converted_leads": converted,
        "conversion_rate_percent": round(converted / total * 100, 1) if total else 0,
        "statuses": CAMPAIGN_STATUSES,
        "channels": CAMPAIGN_CHANNELS,
    })


@app.route("/api/campaigns", methods=["POST"])
@login_required
def create_campaign():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Send campaign details as JSON."}), 400
    clean, error = campaign_payload(data)
    if error:
        return jsonify({"error": error}), 400
    user_id = session["user_id"]
    with get_db_connection() as connection:
        duplicate = connection.execute(
            "SELECT id FROM campaigns WHERE user_id = ? AND lower(name) = lower(?)",
            (user_id, clean["name"]),
        ).fetchone()
        if duplicate:
            return jsonify({"error": "A campaign with this name already exists."}), 409
        cursor = connection.execute(
            """
            INSERT INTO campaigns (user_id, name, description, channel, status, start_date, end_date, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id, clean["name"], clean.get("description", ""),
                clean.get("channel", "Email"), clean.get("status", "Active"),
                clean.get("start_date", ""), clean.get("end_date", ""), now_iso(),
            ),
        )
        row = connection.execute("SELECT * FROM campaigns WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return jsonify(serialize_campaign(row, {})), 201


@app.route("/api/campaigns/<int:campaign_id>", methods=["PATCH"])
@login_required
def update_campaign(campaign_id):
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not data:
        return jsonify({"error": "Send fields to update as JSON."}), 400
    clean, error = campaign_payload(data, partial=True)
    if error:
        return jsonify({"error": error}), 400
    if not clean:
        return jsonify({"error": "Nothing to update."}), 400
    user_id = session["user_id"]
    with get_db_connection() as connection:
        existing = connection.execute(
            "SELECT * FROM campaigns WHERE id = ? AND user_id = ?", (campaign_id, user_id)
        ).fetchone()
        if existing is None:
            return jsonify({"error": "Campaign not found."}), 404
        merged_start = clean.get("start_date", existing["start_date"])
        merged_end = clean.get("end_date", existing["end_date"])
        if merged_start and merged_end and merged_end < merged_start:
            return jsonify({"error": "End date cannot be before start date."}), 400
        if "name" in clean:
            duplicate = connection.execute(
                "SELECT id FROM campaigns WHERE user_id = ? AND lower(name) = lower(?) AND id != ?",
                (user_id, clean["name"], campaign_id),
            ).fetchone()
            if duplicate:
                return jsonify({"error": "A campaign with this name already exists."}), 409
        assignments = ", ".join(f"{key} = ?" for key in clean)
        connection.execute(
            f"UPDATE campaigns SET {assignments} WHERE id = ? AND user_id = ?",
            [*clean.values(), campaign_id, user_id],
        )
        row = connection.execute("SELECT * FROM campaigns WHERE id = ?", (campaign_id,)).fetchone()
        stats = campaign_stats(connection, user_id, campaign_id)
    return jsonify(serialize_campaign(row, stats)), 200


@app.route("/api/campaigns/<int:campaign_id>", methods=["DELETE"])
@login_required
def delete_campaign(campaign_id):
    user_id = session["user_id"]
    with get_db_connection() as connection:
        existing = connection.execute(
            "SELECT id FROM campaigns WHERE id = ? AND user_id = ?", (campaign_id, user_id)
        ).fetchone()
        if existing is None:
            return jsonify({"error": "Campaign not found."}), 404
        connection.execute(
            "UPDATE leads SET campaign_id = NULL WHERE campaign_id = ? AND user_id = ?",
            (campaign_id, user_id),
        )
        connection.execute("DELETE FROM campaigns WHERE id = ? AND user_id = ?", (campaign_id, user_id))
    return jsonify({"message": "Campaign deleted. Its leads were kept and unassigned."}), 200


@app.route("/api/campaigns/<int:campaign_id>/leads", methods=["GET"])
@login_required
def get_campaign_leads(campaign_id):
    user_id = session["user_id"]
    with get_db_connection() as connection:
        existing = connection.execute(
            "SELECT id FROM campaigns WHERE id = ? AND user_id = ?", (campaign_id, user_id)
        ).fetchone()
        if existing is None:
            return jsonify({"error": "Campaign not found."}), 404
        rows = connection.execute(
            """
            SELECT id, name, email, score, category, status, campaign_id
            FROM leads
            WHERE user_id = ? AND (campaign_id = ? OR campaign_id IS NULL)
            ORDER BY score DESC, id DESC
            """,
            (user_id, campaign_id),
        ).fetchall()
    return jsonify([dict(row) for row in rows])


@app.route("/api/campaigns/<int:campaign_id>/leads", methods=["PUT"])
@login_required
def set_campaign_leads(campaign_id):
    """Set the exact list of leads assigned to this campaign."""
    data = request.get_json(silent=True)
    ids = data.get("lead_ids") if isinstance(data, dict) else None
    if not isinstance(ids, list):
        return jsonify({"error": "lead_ids must be a list."}), 400
    try:
        ids = sorted({int(i) for i in ids})
    except (TypeError, ValueError):
        return jsonify({"error": "lead_ids must be numbers."}), 400
    user_id = session["user_id"]
    with get_db_connection() as connection:
        campaign = connection.execute(
            "SELECT name FROM campaigns WHERE id = ? AND user_id = ?", (campaign_id, user_id)
        ).fetchone()
        if campaign is None:
            return jsonify({"error": "Campaign not found."}), 404
        current = {r["id"] for r in connection.execute(
            "SELECT id FROM leads WHERE user_id = ? AND campaign_id = ?", (user_id, campaign_id)
        )}
        owned = {r["id"] for r in connection.execute(
            "SELECT id FROM leads WHERE user_id = ? AND (campaign_id IS NULL OR campaign_id = ?)",
            (user_id, campaign_id),
        )}
        wanted = set(ids)
        if not wanted <= owned:
            return jsonify({"error": "Some leads were not found or belong to another campaign."}), 400
        for lead_id in wanted - current:
            connection.execute("UPDATE leads SET campaign_id = ? WHERE id = ?", (campaign_id, lead_id))
            record_activity(connection, lead_id, "Added to Campaign", campaign["name"])
        for lead_id in current - wanted:
            connection.execute("UPDATE leads SET campaign_id = NULL WHERE id = ?", (lead_id,))
            record_activity(connection, lead_id, "Removed from Campaign", campaign["name"])
    return jsonify({"assigned": len(wanted)}), 200


@app.route("/api/notifications", methods=["GET"])
@login_required
def get_notifications():
    user_id = session["user_id"]
    today = datetime.now().date()
    upcoming_limit = (today + timedelta(days=7)).isoformat()
    with get_db_connection() as connection:
        rows = connection.execute(
            """
            SELECT f.id, f.title, f.due_date, f.status, l.id AS lead_id, l.name AS lead_name
            FROM followups f
            JOIN leads l ON l.id = f.lead_id
            WHERE l.user_id = ? AND f.status = 'Pending'
            ORDER BY f.due_date ASC
            """,
            (user_id,),
        ).fetchall()
    items = []
    for row in rows:
        due = str(row["due_date"])
        if due < today.isoformat():
            kind = "overdue"
        elif due <= upcoming_limit:
            kind = "upcoming"
        else:
            continue
        items.append({
            "id": row["id"],
            "title": row["title"],
            "due_date": due,
            "lead_id": row["lead_id"],
            "lead_name": row["lead_name"],
            "kind": kind,
        })
    return jsonify({
        "count": len(items),
        "notifications": items,
    })


@app.route("/api/followups", methods=["GET"])
@login_required
def get_followups():
    user_id = session["user_id"]
    try:
        with get_db_connection() as connection:
            rows = connection.execute(
                """
                SELECT f.id, f.lead_id, f.title, f.due_date, f.status, f.notes,
                       f.created_at, f.completed_at, l.name AS lead_name,
                       l.email AS lead_email
                FROM followups f
                JOIN leads l ON l.id = f.lead_id
                WHERE l.user_id = ?
                ORDER BY CASE WHEN f.status = 'Pending' THEN 0 ELSE 1 END,
                         f.due_date ASC, f.id DESC
                """,
                (user_id,),
            ).fetchall()
        return jsonify([dict(row) for row in rows])
    except Exception:
        app.logger.exception("Could not load follow-ups")
        return jsonify({"error": "Could not load follow-ups."}), 500


@app.route("/api/followups", methods=["POST"])
@login_required
def create_followup():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Send a JSON object."}), 400
    try:
        lead_id = int(data.get("lead_id", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "Choose a valid lead."}), 400
    title = str(data.get("title", "")).strip()
    due_date = str(data.get("due_date", "")).strip()
    notes = str(data.get("notes", "")).strip()
    if not title or not due_date:
        return jsonify({"error": "Task title and due date are required."}), 400
    try:
        datetime.strptime(due_date, "%Y-%m-%d")
    except ValueError:
        return jsonify({"error": "Due date must be a valid date."}), 400
    user_id = session["user_id"]
    try:
        with get_db_connection() as connection:
            lead = owned_lead(connection, lead_id, user_id)
            if not lead:
                return jsonify({"error": "Selected lead was not found."}), 404
            cursor = connection.execute(
                """
                INSERT INTO followups (lead_id, title, due_date, status, notes, created_at)
                VALUES (?, ?, ?, 'Pending', ?, ?)
                """,
                (lead_id, title, due_date, notes, now_iso()),
            )
            record_activity(connection, lead_id, "Follow-up Created", title)
            row = connection.execute(
                """
                SELECT f.id, f.lead_id, f.title, f.due_date, f.status, f.notes,
                       f.created_at, f.completed_at, l.name AS lead_name, l.email AS lead_email
                FROM followups f JOIN leads l ON l.id = f.lead_id
                WHERE f.id = ? AND l.user_id = ?
                """,
                (cursor.lastrowid, user_id),
            ).fetchone()
        return jsonify(dict(row)), 201
    except Exception:
        app.logger.exception("Could not create follow-up")
        return jsonify({"error": "Could not save follow-up."}), 500


@app.route("/api/followups/<int:followup_id>", methods=["PATCH"])
@login_required
def update_followup(followup_id):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Send a JSON object."}), 400
    allowed = {"title", "due_date", "notes", "status"}
    changes = {key: data[key] for key in allowed if key in data}
    if not changes:
        return jsonify({"error": "No valid changes provided."}), 400
    if "title" in changes:
        changes["title"] = str(changes["title"]).strip()
        if not changes["title"]:
            return jsonify({"error": "Task title cannot be empty."}), 400
    if "due_date" in changes:
        try:
            datetime.strptime(str(changes["due_date"]), "%Y-%m-%d")
        except ValueError:
            return jsonify({"error": "Due date must be a valid date."}), 400
    if "status" in changes and changes["status"] not in ALLOWED_FOLLOWUP_STATUSES:
        return jsonify({"error": "Status must be Pending or Completed."}), 400

    user_id = session["user_id"]
    try:
        with get_db_connection() as connection:
            old = connection.execute(
                """
                SELECT f.* FROM followups f JOIN leads l ON l.id = f.lead_id
                WHERE f.id = ? AND l.user_id = ?
                """,
                (followup_id, user_id),
            ).fetchone()
            if not old:
                return jsonify({"error": "Follow-up not found."}), 404
            assignments = [f"{key} = ?" for key in changes]
            values = list(changes.values())
            if changes.get("status") == "Completed" and old["status"] != "Completed":
                assignments.append("completed_at = ?")
                values.append(now_iso())
            elif changes.get("status") == "Pending":
                assignments.append("completed_at = ?")
                values.append("")
            values.append(followup_id)
            connection.execute(
                f"UPDATE followups SET {', '.join(assignments)} WHERE id = ?",
                values,
            )
            if "status" in changes and changes["status"] != old["status"]:
                record_activity(
                    connection,
                    old["lead_id"],
                    "Follow-up Status Changed",
                    f"{old['title']}: {old['status']} → {changes['status']}",
                )
            elif any(key in changes for key in ("title", "due_date", "notes")):
                record_activity(connection, old["lead_id"], "Follow-up Updated", old["title"])
            row = connection.execute(
                """
                SELECT f.id, f.lead_id, f.title, f.due_date, f.status, f.notes,
                       f.created_at, f.completed_at, l.name AS lead_name, l.email AS lead_email
                FROM followups f JOIN leads l ON l.id = f.lead_id
                WHERE f.id = ? AND l.user_id = ?
                """,
                (followup_id, user_id),
            ).fetchone()
        return jsonify(dict(row)), 200
    except Exception:
        app.logger.exception("Could not update follow-up")
        return jsonify({"error": "Could not update follow-up."}), 500


@app.route("/api/followups/<int:followup_id>", methods=["DELETE"])
@login_required
def delete_followup(followup_id):
    user_id = session["user_id"]
    try:
        with get_db_connection() as connection:
            row = connection.execute(
                """
                SELECT f.lead_id, f.title
                FROM followups f JOIN leads l ON l.id = f.lead_id
                WHERE f.id = ? AND l.user_id = ?
                """,
                (followup_id, user_id),
            ).fetchone()
            if not row:
                return jsonify({"error": "Follow-up not found."}), 404
            connection.execute("DELETE FROM followups WHERE id = ?", (followup_id,))
            record_activity(connection, row["lead_id"], "Follow-up Deleted", row["title"])
        return jsonify({"message": "Follow-up deleted."}), 200
    except Exception:
        app.logger.exception("Could not delete follow-up")
        return jsonify({"error": "Could not delete follow-up."}), 500


@app.route("/api/predict", methods=["POST"])
@login_required
def predict():
    try:
        data = request.get_json(silent=True)
        result = run_prediction(data)
        return jsonify({
            "intent_score": result["intent_score"],
            "probability": result["probability"],
            "category": result["category"],
            "predicted_subscription": result["predicted_subscription"],
        })
    except ValueError as error:
        return jsonify({"error": str(error)}), 400
    except Exception:
        app.logger.exception("Prediction failed")
        return jsonify({"error": "Prediction failed. Check the backend terminal."}), 500


if __name__ == "__main__":
    app.run(debug=True, port=5000, use_reloader=False)
