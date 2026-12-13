// Paste your live Render backend URL here once deployed (e.g., "https://daily-expenses-api.onrender.com")
const DEFAULT_CLOUD_API_URL = "https://expense-tracker-ekpz.onrender.com";

function getDefaultApiBaseUrl() {
  const hasCloudUrl =
    DEFAULT_CLOUD_API_URL && !DEFAULT_CLOUD_API_URL.includes("YOUR-RENDER-APP");

  if (window.location.protocol === "file:") {
    return hasCloudUrl ? DEFAULT_CLOUD_API_URL : "http://10.0.2.2:8000";
  }
  if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
    return "http://127.0.0.1:8000";
  }
  if (window.location.protocol === "https:") {
    return hasCloudUrl ? DEFAULT_CLOUD_API_URL : `http://${window.location.hostname}:8000`;
  }
  return `http://${window.location.hostname}:8000`;
}

let API_BASE_URL = localStorage.getItem("api_base_url") || getDefaultApiBaseUrl();

const CATEGORY_META = {
  Food: { icon: "🍽️", color: "#10b981", bg: "#d1fae5" },
  Transport: { icon: "🚌", color: "#3b82f6", bg: "#dbeafe" },
  Shopping: { icon: "🛍️", color: "#f59e0b", bg: "#fef3c7" },
  Bills: { icon: "🧾", color: "#ef4444", bg: "#fee2e2" },
  Entertainment: { icon: "🎬", color: "#8b5cf6", bg: "#ede9fe" },
  Other: { icon: "📦", color: "#64748b", bg: "#f1f5f9" },
};

const apiStatusEl = document.getElementById("api-status");
const totalExpensesEl = document.getElementById("total-expenses");
const transactionCountEl = document.getElementById("transaction-count");
const expensesListEl = document.getElementById("expenses-list");
const breakdownListEl = document.getElementById("breakdown-list");

const tabTransactions = document.getElementById("tab-transactions");
const tabBreakdown = document.getElementById("tab-breakdown");
const viewTransactions = document.getElementById("view-transactions");
const viewBreakdown = document.getElementById("view-breakdown");

const filterCategoryEl = document.getElementById("filter-category");
const filterDateEl = document.getElementById("filter-date");
const filterMonthEl = document.getElementById("monthSelect");
const filterSearchEl = document.getElementById("filter-search");
const clearFiltersBtn = document.getElementById("btn-clear-filters");
const allTimeBtn = document.getElementById("btn-all-time");
const exportCsvBtn = document.getElementById("btn-export-csv");

const insightDailyAvgEl = document.getElementById("insight-daily-avg");
const insightHighestEl = document.getElementById("insight-highest");
const insightHighestSubEl = document.getElementById("insight-highest-sub");
const dailyChartEl = document.getElementById("daily-chart");

const fabAdd = document.getElementById("fab-add");
const modalEl = document.getElementById("expense-modal");
const modalTitleEl = document.getElementById("modal-title");
const closeModalBtn = document.getElementById("btn-close-modal");
const cancelModalBtn = document.getElementById("btn-cancel-modal");
const expenseForm = document.getElementById("expense-form");

const idInput = document.getElementById("expense-id");
const titleInput = document.getElementById("expense-title");
const amountInput = document.getElementById("expense-amount");
const categoryInput = document.getElementById("expense-category");
const dateInput = document.getElementById("expense-date");
const notesInput = document.getElementById("expense-notes");
const toastEl = document.getElementById("toast");

const confirmModalEl = document.getElementById("confirmModal");
const confirmTitleEl = document.getElementById("confirm-title");
const confirmMessageEl = document.getElementById("confirm-message");
const confirmCancelBtn = document.getElementById("btn-confirm-cancel");
const confirmOkBtn = document.getElementById("btn-confirm-ok");

const serverSettingsBtn = document.getElementById("btn-server-settings");
const serverModalEl = document.getElementById("serverModal");
const closeServerBtn = document.getElementById("btn-close-server");
const resetServerBtn = document.getElementById("btn-reset-server");
const serverForm = document.getElementById("server-form");
const serverUrlInput = document.getElementById("server-url-input");

let currentExpenses = [];
let toastTimer = null;
let searchDebounceTimer = null;

function formatCurrency(value) {
  return `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function getTodayISO() {
  return new Date().toISOString().split("T")[0];
}

function showToast(message, isError = false) {
  toastEl.textContent = message;
  toastEl.classList.toggle("error", isError);
  toastEl.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 3000);
}

function setOnlineStatus(online) {
  apiStatusEl.textContent = online ? "Connected" : "Offline";
  apiStatusEl.className = `status-pill ${online ? "status-online" : "status-offline"}`;
}

async function fetchSummary() {
  const params = new URLSearchParams();
  if (filterDateEl.value) {
    params.set("date", filterDateEl.value);
  } else if (filterMonthEl.value) {
    params.set("month", filterMonthEl.value);
  }
  const query = params.toString();
  const res = await fetch(`${API_BASE_URL}/expenses/summary${query ? `?${query}` : ""}`);
  if (!res.ok) throw new Error("Failed to load summary");
  const data = await res.json();
  totalExpensesEl.textContent = formatCurrency(data.total_expenses);
  const count = data.transaction_count;
  transactionCountEl.textContent = `${count} ${count === 1 ? "transaction" : "transactions"}`;
  renderBreakdown(data.category_breakdown || {}, data.total_expenses || 0);
}

async function fetchAnalytics() {
  const params = new URLSearchParams();
  if (filterMonthEl.value) params.set("month", filterMonthEl.value);
  const query = params.toString();
  const res = await fetch(`${API_BASE_URL}/expenses/analytics${query ? `?${query}` : ""}`);
  if (!res.ok) throw new Error("Failed to load analytics");
  const data = await res.json();

  insightDailyAvgEl.textContent = formatCurrency(data.daily_average || 0);
  if (data.highest_expense) {
    insightHighestEl.textContent = formatCurrency(data.highest_expense.amount);
    insightHighestSubEl.textContent = `${data.highest_expense.title} (${data.highest_expense.category})`;
  } else {
    insightHighestEl.textContent = "₹0.00";
    insightHighestSubEl.textContent = "—";
  }
  renderDailyChart(data.daily_totals || []);
}

function buildFilterParams() {
  const params = new URLSearchParams();
  if (filterCategoryEl.value) params.set("category", filterCategoryEl.value);
  if (filterDateEl.value) {
    params.set("date", filterDateEl.value);
  } else if (filterMonthEl.value) {
    params.set("month", filterMonthEl.value);
  }
  if (filterSearchEl.value.trim()) params.set("search", filterSearchEl.value.trim());
  return params;
}

function formatMonthLabel(ym, prefix = "") {
  const [year, month] = ym.split("-").map(Number);
  const dateObj = new Date(year, month - 1, 1);
  const formatted = dateObj.toLocaleDateString("en-US", {
    month: prefix ? "short" : "long",
    year: "numeric",
  });
  return prefix ? `${prefix} (${formatted})` : formatted;
}

function populateMonthOptions(expenses) {
  const selected = filterMonthEl.value;
  const now = new Date();
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonth = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;

  const monthSet = new Set();
  expenses.forEach((exp) => {
    if (exp.date && exp.date.length >= 7) {
      monthSet.add(exp.date.slice(0, 7));
    }
  });
  monthSet.delete(thisMonth);
  monthSet.delete(lastMonth);

  const otherMonths = Array.from(monthSet).sort().reverse();
  const options = [
    `<option value="">All Time</option>`,
    `<option value="${thisMonth}">${formatMonthLabel(thisMonth, "This Month")}</option>`,
    `<option value="${lastMonth}">${formatMonthLabel(lastMonth, "Last Month")}</option>`,
    ...otherMonths.map((ym) => `<option value="${ym}">${formatMonthLabel(ym)}</option>`),
  ];

  filterMonthEl.innerHTML = options.join("");
  filterMonthEl.value = selected;
  allTimeBtn.classList.toggle("hidden", !filterMonthEl.value);
}

async function fetchExpenses() {
  const query = buildFilterParams().toString();
  const url = `${API_BASE_URL}/expenses${query ? `?${query}` : ""}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("Failed to load expenses");
  currentExpenses = await res.json();
  if (!filterMonthEl.value && !filterCategoryEl.value && !filterDateEl.value && !filterSearchEl.value.trim()) {
    populateMonthOptions(currentExpenses);
  }
  renderExpenses(currentExpenses);
}

async function refreshAll() {
  try {
    await Promise.all([fetchExpenses(), fetchSummary(), fetchAnalytics()]);
    setOnlineStatus(true);
  } catch (err) {
    setOnlineStatus(false);
    showToast("Cannot reach API server at port 8000", true);
  }
}

function renderExpenses(expenses) {
  if (!expenses.length) {
    expensesListEl.innerHTML = `<div class="empty-state">No expenses found. Tap + to add one.</div>`;
    return;
  }

  expensesListEl.innerHTML = expenses
    .map((exp) => {
      const meta = CATEGORY_META[exp.category] || CATEGORY_META.Other;
      const notesHtml = exp.notes
        ? `<div class="expense-notes">${escapeHtml(exp.notes)}</div>`
        : "";
      return `
        <article class="expense-card">
          <div class="cat-badge" style="background:${meta.bg}">${meta.icon}</div>
          <div class="expense-info">
            <div class="expense-title">${escapeHtml(exp.title)}</div>
            <div class="expense-meta">${escapeHtml(exp.category)} • ${escapeHtml(exp.date)}</div>
            ${notesHtml}
          </div>
          <div class="expense-right">
            <div class="expense-amount">${formatCurrency(exp.amount)}</div>
            <div class="expense-actions">
              <button class="action-btn" type="button" onclick="openEditModal(${exp.id})">Edit</button>
              <button class="action-btn delete" type="button" onclick="deleteExpense(${exp.id})">Delete</button>
            </div>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderBreakdown(breakdown, total) {
  const entries = Object.entries(breakdown).sort((a, b) => b[1] - a[1]);
  if (!entries.length) {
    breakdownListEl.innerHTML = `<div class="empty-state">No category data yet.</div>`;
    return;
  }

  breakdownListEl.innerHTML = entries
    .map(([category, amount]) => {
      const meta = CATEGORY_META[category] || CATEGORY_META.Other;
      const pct = total > 0 ? Math.round((amount / total) * 100) : 0;
      return `
        <div class="breakdown-card">
          <div class="breakdown-header">
            <span>${meta.icon} ${escapeHtml(category)}</span>
            <span>${formatCurrency(amount)} (${pct}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill" style="width:${pct}%;background:${meta.color}"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderDailyChart(dailyTotals) {
  if (!dailyTotals.length) {
    dailyChartEl.innerHTML = `<div class="empty-state" style="padding:20px 0;width:100%;">No daily spending data yet.</div>`;
    return;
  }

  const maxVal = Math.max(...dailyTotals.map((d) => d.total), 1);
  dailyChartEl.innerHTML = dailyTotals
    .map((item) => {
      const heightPct = Math.max(Math.round((item.total / maxVal) * 100), 6);
      const shortDate = item.date.slice(5);
      const shortAmt = item.total >= 1000 ? `${(item.total / 1000).toFixed(1)}k` : Math.round(item.total);
      return `
        <div class="chart-col">
          <span class="chart-bar-val">₹${shortAmt}</span>
          <div class="chart-bar" style="height:${heightPct}%"></div>
          <span class="chart-bar-label">${escapeHtml(shortDate)}</span>
        </div>
      `;
    })
    .join("");
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function openAddModal() {
  idInput.value = "";
  modalTitleEl.textContent = "Add Expense";
  titleInput.value = "";
  amountInput.value = "";
  categoryInput.value = "Food";
  dateInput.value = getTodayISO();
  notesInput.value = "";
  modalEl.classList.remove("hidden");
}

window.openEditModal = function (id) {
  const exp = currentExpenses.find((item) => item.id === id);
  if (!exp) return;
  idInput.value = exp.id;
  modalTitleEl.textContent = "Edit Expense";
  titleInput.value = exp.title;
  amountInput.value = exp.amount;
  categoryInput.value = exp.category;
  dateInput.value = exp.date;
  notesInput.value = exp.notes || "";
  modalEl.classList.remove("hidden");
};

function showConfirmDialog({ title, message, confirmText = "Delete" }) {
  return new Promise((resolve) => {
    confirmTitleEl.textContent = title;
    confirmMessageEl.textContent = message;
    confirmOkBtn.textContent = confirmText;
    confirmModalEl.classList.remove("hidden");

    const cleanup = (result) => {
      confirmModalEl.classList.add("hidden");
      confirmCancelBtn.removeEventListener("click", onCancel);
      confirmOkBtn.removeEventListener("click", onConfirm);
      confirmModalEl.removeEventListener("click", onBackdrop);
      document.removeEventListener("keydown", onKeyDown);
      resolve(result);
    };

    const onCancel = () => cleanup(false);
    const onConfirm = () => cleanup(true);
    const onBackdrop = (e) => {
      if (e.target === confirmModalEl) cleanup(false);
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") cleanup(false);
    };

    confirmCancelBtn.addEventListener("click", onCancel);
    confirmOkBtn.addEventListener("click", onConfirm);
    confirmModalEl.addEventListener("click", onBackdrop);
    document.addEventListener("keydown", onKeyDown);
  });
}

window.deleteExpense = async function (id) {
  const exp = currentExpenses.find((item) => item.id === id);
  const label = exp
    ? `"${exp.title}" (${formatCurrency(exp.amount)})`
    : "this expense";
  const confirmed = await showConfirmDialog({
    title: "Delete Expense",
    message: `Are you sure you want to delete ${label}? This action cannot be undone.`,
    confirmText: "Delete",
  });
  if (!confirmed) return;

  try {
    const res = await fetch(`${API_BASE_URL}/expenses/${id}`, { method: "DELETE" });
    if (!res.ok) throw new Error("Delete failed");
    showToast("Expense deleted");
    await refreshAll();
  } catch (err) {
    showToast("Failed to delete expense", true);
  }
};

function closeModal() {
  modalEl.classList.add("hidden");
}

expenseForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = idInput.value;
  const payload = {
    title: titleInput.value.trim(),
    amount: parseFloat(amountInput.value),
    category: categoryInput.value,
    date: dateInput.value,
    notes: notesInput.value.trim() || null,
  };

  try {
    const url = id ? `${API_BASE_URL}/expenses/${id}` : `${API_BASE_URL}/expenses`;
    const method = id ? "PUT" : "POST";
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.detail || "Save failed");
    }

    closeModal();
    showToast(id ? "Expense updated" : "Expense added");
    await refreshAll();
  } catch (err) {
    showToast(err.message, true);
  }
});

tabTransactions.addEventListener("click", () => {
  tabTransactions.classList.add("active");
  tabBreakdown.classList.remove("active");
  viewTransactions.classList.add("active");
  viewBreakdown.classList.remove("active");
});

tabBreakdown.addEventListener("click", () => {
  tabBreakdown.classList.add("active");
  tabTransactions.classList.remove("active");
  viewBreakdown.classList.add("active");
  viewTransactions.classList.remove("active");
});

filterCategoryEl.addEventListener("change", refreshAll);
filterDateEl.addEventListener("change", refreshAll);
filterMonthEl.addEventListener("change", () => {
  filterDateEl.value = "";
  allTimeBtn.classList.toggle("hidden", !filterMonthEl.value);
  refreshAll();
});
allTimeBtn.addEventListener("click", () => {
  filterMonthEl.value = "";
  allTimeBtn.classList.add("hidden");
  refreshAll();
});
filterSearchEl.addEventListener("input", () => {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(refreshAll, 250);
});
clearFiltersBtn.addEventListener("click", () => {
  filterCategoryEl.value = "";
  filterDateEl.value = "";
  filterSearchEl.value = "";
  refreshAll();
});

exportCsvBtn.addEventListener("click", () => {
  const query = buildFilterParams().toString();
  const url = `${API_BASE_URL}/expenses/export/csv${query ? `?${query}` : ""}`;
  const link = document.createElement("a");
  link.href = url;
  link.download = "daily_expenses.csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast("Downloading daily_expenses.csv");
});

fabAdd.addEventListener("click", openAddModal);
closeModalBtn.addEventListener("click", closeModal);
cancelModalBtn.addEventListener("click", closeModal);

serverSettingsBtn.addEventListener("click", () => {
  serverUrlInput.value = API_BASE_URL;
  serverModalEl.classList.remove("hidden");
});
closeServerBtn.addEventListener("click", () => serverModalEl.classList.add("hidden"));
resetServerBtn.addEventListener("click", () => {
  localStorage.removeItem("api_base_url");
  API_BASE_URL = getDefaultApiBaseUrl();
  serverModalEl.classList.add("hidden");
  showToast(`Server reset to ${API_BASE_URL}`);
  refreshAll();
});
serverForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const url = serverUrlInput.value.trim().replace(/\/+$/, "");
  if (!url) return;
  localStorage.setItem("api_base_url", url);
  API_BASE_URL = url;
  serverModalEl.classList.add("hidden");
  showToast(`Connected to ${API_BASE_URL}`);
  refreshAll();
});

refreshAll();
