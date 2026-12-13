import csv
from datetime import datetime, timezone
import io
import os
import re
from typing import Any, Dict, Optional, Tuple

from flask import Flask, Response, jsonify, request
from flask_cors import CORS

from database import get_db_connection, init_db

DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")

app = Flask(__name__)
CORS(app)

init_db()


def _validate_expense_payload(
    data: Any, partial: bool = False
) -> Tuple[Optional[Dict[str, Any]], Optional[str]]:
    """Validate incoming JSON payload for creating or updating an expense."""
    if not isinstance(data, dict):
        return None, "Request body must be a JSON object"

    cleaned: Dict[str, Any] = {}

    if not partial or "title" in data:
        title = data.get("title")
        if not isinstance(title, str) or not title.strip():
            return None, "title must be a non-empty string"
        cleaned["title"] = title.strip()

    if not partial or "amount" in data:
        amount = data.get("amount")
        if isinstance(amount, bool) or not isinstance(amount, (int, float)):
            return None, "amount must be a number"
        if float(amount) <= 0:
            return None, "amount must be greater than 0"
        cleaned["amount"] = float(amount)

    if not partial or "category" in data:
        category = data.get("category")
        if not isinstance(category, str) or not category.strip():
            return None, "category must be a non-empty string"
        cleaned["category"] = category.strip()

    if not partial or "date" in data:
        date_val = data.get("date")
        if not isinstance(date_val, str) or not DATE_PATTERN.match(date_val):
            return None, "date must be in YYYY-MM-DD format"
        cleaned["date"] = date_val

    if "notes" in data:
        notes = data.get("notes")
        if notes is not None and not isinstance(notes, str):
            return None, "notes must be a string or null"
        cleaned["notes"] = notes
    elif not partial:
        cleaned["notes"] = None

    return cleaned, None


@app.route("/", methods=["GET"])
def health_check():
    """Health check endpoint."""
    return jsonify({"status": "ok", "message": "Daily Expenses API is running"}), 200


@app.route("/expenses", methods=["POST"])
def create_expense():
    """Create a new expense record."""
    data = request.get_json(silent=True)
    cleaned, error = _validate_expense_payload(data, partial=False)
    if error:
        return jsonify({"detail": error}), 400

    created_at = datetime.now(timezone.utc).isoformat()
    conn = get_db_connection()
    try:
        cursor = conn.execute(
            """
            INSERT INTO expenses (title, amount, category, date, notes, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                cleaned["title"],
                cleaned["amount"],
                cleaned["category"],
                cleaned["date"],
                cleaned["notes"],
                created_at,
            ),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM expenses WHERE id = ?", (cursor.lastrowid,)
        ).fetchone()
        return jsonify(dict(row)), 201
    finally:
        conn.close()


def _build_expense_filters():
    """Build SQL WHERE clause and params from common query parameters."""
    category = request.args.get("category")
    date_val = request.args.get("date")
    month_val = request.args.get("month")
    search_val = request.args.get("search")

    clause = " WHERE 1=1"
    params = []

    if category:
        clause += " AND category = ?"
        params.append(category)
    if date_val:
        clause += " AND date = ?"
        params.append(date_val)
    elif month_val:
        clause += " AND date LIKE ?"
        params.append(f"{month_val}%")
    if search_val:
        clause += " AND (LOWER(title) LIKE ? OR LOWER(COALESCE(notes, '')) LIKE ?)"
        like_term = f"%{search_val.strip().lower()}%"
        params.extend([like_term, like_term])

    return clause, params


@app.route("/expenses", methods=["GET"])
def get_expenses():
    """Retrieve all expenses ordered by date descending and id descending."""
    clause, params = _build_expense_filters()
    query = f"SELECT * FROM expenses{clause} ORDER BY date DESC, id DESC"

    conn = get_db_connection()
    try:
        rows = conn.execute(query, params).fetchall()
        return jsonify([dict(row) for row in rows]), 200
    finally:
        conn.close()


@app.route("/expenses/analytics", methods=["GET"])
def get_expenses_analytics():
    """Return 7-day daily totals, highest expense, and daily average."""
    month_val = request.args.get("month")
    clause = " WHERE 1=1"
    params = []
    if month_val:
        clause += " AND date LIKE ?"
        params.append(f"{month_val}%")

    conn = get_db_connection()
    try:
        daily_rows = conn.execute(
            f"""
            SELECT date, SUM(amount) AS total
            FROM expenses{clause}
            GROUP BY date
            ORDER BY date DESC
            LIMIT 7
            """,
            params,
        ).fetchall()

        daily_totals = [
            {"date": row["date"], "total": float(row["total"])}
            for row in reversed(daily_rows)
        ]

        highest_row = conn.execute(
            f"""
            SELECT title, amount, category, date
            FROM expenses{clause}
            ORDER BY amount DESC, id DESC
            LIMIT 1
            """,
            params,
        ).fetchone()

        highest_expense = (
            {
                "title": highest_row["title"],
                "amount": float(highest_row["amount"]),
                "category": highest_row["category"],
                "date": highest_row["date"],
            }
            if highest_row
            else None
        )

        avg_row = conn.execute(
            f"""
            SELECT COALESCE(SUM(amount), 0) AS total_sum, COUNT(DISTINCT date) AS active_days
            FROM expenses{clause}
            """,
            params,
        ).fetchone()

        active_days = avg_row["active_days"] or 0
        daily_average = (
            float(avg_row["total_sum"]) / active_days if active_days > 0 else 0.0
        )

        return (
            jsonify(
                {
                    "daily_totals": daily_totals,
                    "highest_expense": highest_expense,
                    "daily_average": daily_average,
                }
            ),
            200,
        )
    finally:
        conn.close()


@app.route("/expenses/export/csv", methods=["GET"])
def export_expenses_csv():
    """Export matching expenses as a downloadable CSV file."""
    clause, params = _build_expense_filters()
    query = f"SELECT id, title, amount, category, date, notes FROM expenses{clause} ORDER BY date DESC, id DESC"

    conn = get_db_connection()
    try:
        rows = conn.execute(query, params).fetchall()
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["ID", "Title", "Amount", "Category", "Date", "Notes"])
        for row in rows:
            writer.writerow(
                [
                    row["id"],
                    row["title"],
                    row["amount"],
                    row["category"],
                    row["date"],
                    row["notes"] or "",
                ]
            )

        return Response(
            output.getvalue(),
            mimetype="text/csv",
            headers={
                "Content-Disposition": "attachment; filename=daily_expenses.csv"
            },
        )
    finally:
        conn.close()


@app.route("/expenses/summary", methods=["GET"])
def get_expenses_summary():
    """Calculate total expenses, transaction count, and category breakdown."""
    date_val = request.args.get("date")
    month_val = request.args.get("month")

    query = "SELECT amount, category FROM expenses WHERE 1=1"
    params = []

    if date_val is not None:
        query += " AND date = ?"
        params.append(date_val)
    elif month_val is not None:
        query += " AND date LIKE ?"
        params.append(f"{month_val}%")

    conn = get_db_connection()
    try:
        rows = conn.execute(query, params).fetchall()
        total_expenses = sum(float(row["amount"]) for row in rows)
        category_breakdown: Dict[str, float] = {}
        for row in rows:
            cat = row["category"]
            category_breakdown[cat] = category_breakdown.get(cat, 0.0) + float(
                row["amount"]
            )

        return (
            jsonify(
                {
                    "total_expenses": total_expenses,
                    "transaction_count": len(rows),
                    "category_breakdown": category_breakdown,
                }
            ),
            200,
        )
    finally:
        conn.close()


@app.route("/expenses/<int:expense_id>", methods=["GET"])
def get_expense(expense_id: int):
    """Retrieve a single expense by ID."""
    conn = get_db_connection()
    try:
        row = conn.execute(
            "SELECT * FROM expenses WHERE id = ?", (expense_id,)
        ).fetchone()
        if row is None:
            return jsonify({"detail": "Expense not found"}), 404
        return jsonify(dict(row)), 200
    finally:
        conn.close()


@app.route("/expenses/<int:expense_id>", methods=["PUT"])
def update_expense(expense_id: int):
    """Update an existing expense by ID."""
    data = request.get_json(silent=True)
    cleaned, error = _validate_expense_payload(data, partial=True)
    if error:
        return jsonify({"detail": error}), 400

    conn = get_db_connection()
    try:
        existing = conn.execute(
            "SELECT * FROM expenses WHERE id = ?", (expense_id,)
        ).fetchone()
        if existing is None:
            return jsonify({"detail": "Expense not found"}), 404

        if cleaned:
            assignments = ", ".join(f"{key} = ?" for key in cleaned.keys())
            values = list(cleaned.values()) + [expense_id]
            conn.execute(
                f"UPDATE expenses SET {assignments} WHERE id = ?", values
            )
            conn.commit()

        updated = conn.execute(
            "SELECT * FROM expenses WHERE id = ?", (expense_id,)
        ).fetchone()
        return jsonify(dict(updated)), 200
    finally:
        conn.close()


@app.route("/expenses/<int:expense_id>", methods=["DELETE"])
def delete_expense(expense_id: int):
    """Delete an expense by ID."""
    conn = get_db_connection()
    try:
        existing = conn.execute(
            "SELECT id FROM expenses WHERE id = ?", (expense_id,)
        ).fetchone()
        if existing is None:
            return jsonify({"detail": "Expense not found"}), 404

        conn.execute("DELETE FROM expenses WHERE id = ?", (expense_id,))
        conn.commit()
        return jsonify({"message": "Expense deleted successfully"}), 200
    finally:
        conn.close()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    app.run(host="0.0.0.0", port=port, debug=True)
