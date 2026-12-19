// Admin dashboard starter. Hash router, fetch helpers, small SVG charts. No framework.

const $ = (sel, root = document) => root.querySelector(sel);
const view = $("#view");
const state = { me: null, days: Number(localStorage.getItem("days") || 30), table: { q: "", platform: "", sort: "spend", dir: "desc", page: 1 } };

const nf = new Intl.NumberFormat("en-US");
const fmt = {
  money: (n) => nf.format(Math.round(n)),
  compact: (n) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n),
  pct: (n) => `${(n * 100).toFixed(2)}%`,
  delta: (d) => (d === null ? "n/a" : `${d >= 0 ? "+" : ""}${(d * 100).toFixed(1)}%`),
};

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

class ApiError extends Error {
  constructor(path, status) {
    super(`${path}: HTTP ${status}`);
    this.status = status;
  }
}

async function request(path, init) {
  const res = await fetch(path, init);
  if (res.status === 401) {
    location.href = `/signin?next=${encodeURIComponent(location.pathname)}`;
    throw new ApiError(path, 401);
  }
  if (!res.ok) throw new ApiError(path, res.status);
  return res.json();
}

const api = (path, params = {}) => request(`/api/${path}?${new URLSearchParams({ days: state.days, ...params })}`);

// ---------- charts

function lineChart(points, { key = "spend", width = 640, height = 240 } = {}) {
  const pad = { l: 48, r: 12, t: 12, b: 24 };
  const vals = points.map((p) => p[key]);
  const max = Math.max(...vals, 1) * 1.1;
  const x = (i) => pad.l + (i * (width - pad.l - pad.r)) / Math.max(1, points.length - 1);
  const y = (v) => height - pad.b - (v / max) * (height - pad.t - pad.b);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`).join("");
  const area = `${line}L${x(points.length - 1)},${height - pad.b}L${x(0)},${height - pad.b}Z`;
  const ticks = [0, 0.5, 1].map((t) => max * t);
  const labels = [0, Math.floor(points.length / 2), points.length - 1].filter((i) => points[i]);
  return `<svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="Daily ${key}">
    ${ticks.map((t) => `<line class="grid" x1="${pad.l}" x2="${width - pad.r}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${pad.l - 6}" y="${y(t) + 4}" text-anchor="end">${fmt.compact(t)}</text>`).join("")}
    <path class="area" d="${area}"/><path class="line" d="${line}" vector-effect="non-scaling-stroke"/>
    ${labels.map((i) => `<text class="axis" x="${x(i)}" y="${height - 6}" text-anchor="${i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}">${points[i].date.slice(5)}</text>`).join("")}
    <circle class="dot" r="3.5" cx="-10" cy="-10"/>
  </svg>`;
}

function bindChart(el, points, key = "spend") {
  const svg = $("svg", el);
  const dot = $(".dot", svg);
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  el.append(tip);
  const vb = svg.viewBox.baseVal;
  svg.addEventListener("pointermove", (e) => {
    const r = svg.getBoundingClientRect();
    const fx = ((e.clientX - r.left) / r.width) * vb.width;
    const i = Math.round(((fx - 48) / (vb.width - 60)) * (points.length - 1));
    const p = points[Math.min(points.length - 1, Math.max(0, i))];
    if (!p) return;
    const max = Math.max(...points.map((q) => q[key]), 1) * 1.1;
    const cx = 48 + (points.indexOf(p) * (vb.width - 60)) / Math.max(1, points.length - 1);
    const cy = vb.height - 24 - (p[key] / max) * (vb.height - 36);
    dot.setAttribute("cx", cx);
    dot.setAttribute("cy", cy);
    tip.hidden = false;
    tip.style.left = `${(cx / vb.width) * r.width}px`;
    tip.style.top = `${(cy / vb.height) * r.height}px`;
    tip.textContent = `${p.date}  ${fmt.money(p[key])}`;
  });
  svg.addEventListener("pointerleave", () => {
    tip.hidden = true;
    dot.setAttribute("cx", -10);
  });
}

// ---------- pages

const pages = {
  async overview() {
    const [s, series, platforms, top] = await Promise.all([
      api("summary"),
      api("series"),
      api("platforms"),
      api("campaigns", { size: 5 }),
    ]);
    const kpi = (label, value, d, goodWhenUp = true) => {
      const cls = d === null || Math.abs(d) < 0.005 ? "flat" : (d > 0) === goodWhenUp ? "up" : "down";
      return `<div class="card kpi"><div class="label">${label}</div><div class="value">${value}</div><div class="delta ${cls}">${fmt.delta(d)} vs previous ${s.days} days</div></div>`;
    };
    view.innerHTML = `
      <section class="kpis">
        ${kpi("Spend", fmt.compact(s.current.spend), s.delta.spend)}
        ${kpi("Clicks", fmt.compact(s.current.clicks), s.delta.clicks)}
        ${kpi("CPM", fmt.money(s.current.cpm), s.delta.cpm, false)}
        ${kpi("Cost per conversion", fmt.money(s.current.cpa), s.delta.cpa, false)}
      </section>
      <section class="split">
        <div class="card"><h2>Daily spend</h2><div class="chart" id="chart">${lineChart(series)}</div></div>
        <div class="card"><h2>Spend by platform</h2><div class="bars">
          ${platforms.map((p) => `<div class="bar-row"><div class="meta"><span>${esc(p.platform)}</span><span>${fmt.compact(p.spend)} · ${(p.share * 100).toFixed(0)}%</span></div><div class="bar-track"><div class="bar-fill" style="width:${(p.share * 100).toFixed(1)}%"></div></div></div>`).join("")}
        </div></div>
      </section>
      <section class="card"><h2>Top campaigns</h2>${campaignRows(top.items, false)}</section>`;
    bindChart($("#chart"), series);
  },

  async campaigns() {
    const t = state.table;
    const data = await api("campaigns", { q: t.q, platform: t.platform, sort: t.sort, dir: t.dir, page: t.page, size: 10 });
    view.innerHTML = `
      <section class="card">
        <div class="toolbar">
          <input id="q" type="search" placeholder="Search name or ID" value="${esc(t.q)}" aria-label="Search campaigns">
          <select id="platform" aria-label="Platform">
            ${["", "Meta", "TikTok", "Google", "YouTube"].map((p) => `<option value="${p}" ${p === t.platform ? "selected" : ""}>${p || "All platforms"}</option>`).join("")}
          </select>
          <a class="btn ghost" id="export" href="/api/campaigns.csv?${new URLSearchParams({ days: state.days, q: t.q, platform: t.platform, sort: t.sort, dir: t.dir })}" download>Export CSV</a>
        </div>
        ${campaignRows(data.items, true)}
        <div class="pager">
          <span>${data.total} campaigns · page ${data.page} of ${data.pages}</span>
          <button class="btn ghost" id="prev" ${data.page <= 1 ? "disabled" : ""}>Previous</button>
          <button class="btn ghost" id="next" ${data.page >= data.pages ? "disabled" : ""}>Next</button>
        </div>
      </section>`;
    let timer;
    $("#q").addEventListener("input", (e) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        Object.assign(t, { q: e.target.value, page: 1 });
        render().then(() => {
          const q = $("#q");
          q.focus();
          q.setSelectionRange(q.value.length, q.value.length);
        });
      }, 250);
    });
    $("#platform").addEventListener("change", (e) => {
      Object.assign(t, { platform: e.target.value, page: 1 });
      render();
    });
    $("#prev").addEventListener("click", () => {
      t.page -= 1;
      render();
    });
    $("#next").addEventListener("click", () => {
      t.page += 1;
      render();
    });
    view.querySelectorAll("th button").forEach((b) =>
      b.addEventListener("click", () => {
        const key = b.dataset.sort;
        Object.assign(t, { dir: t.sort === key && t.dir === "desc" ? "asc" : "desc", sort: key, page: 1 });
        render();
      }),
    );
  },

  async users() {
    const users = await api("users");
    view.innerHTML = `<section class="card"><h2>${users.length} users</h2><div class="scroll"><table>
      <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Status</th><th>Last seen</th></tr></thead>
      <tbody>${users.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.username)}</td><td><span class="pill">${esc(u.role)}</span></td><td><span class="pill ${u.active ? "ok" : "warn"}">${u.active ? "Active" : "Disabled"}</span></td><td>${u.lastSeen}</td></tr>`).join("")}</tbody>
    </table></div></section>`;
  },

  async settings() {
    if (state.me.role !== "admin") {
      view.innerHTML = `<section class="card empty">Settings need the admin role.</section>`;
      return;
    }
    const saved = await request("/api/settings");
    view.innerHTML = `<section class="card"><h2>Workspace settings</h2>
      <form class="form" id="settings">
        <label>Organization name<input name="org" required value="${esc(saved.org)}"></label>
        <label>Currency<select name="currency">${["VND", "USD", "SGD"].map((c) => `<option ${c === saved.currency ? "selected" : ""}>${c}</option>`).join("")}</select></label>
        <label>Monthly budget<input name="budget" type="number" min="0" step="1000" value="${esc(saved.budget)}"></label>
        <div><button class="btn">Save</button> <span class="saved" id="ok" role="status"></span></div>
      </form></section>`;
    $("#settings").addEventListener("submit", async (e) => {
      e.preventDefault();
      const ok = $("#ok");
      try {
        await request("/api/settings", {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
        });
        ok.textContent = "Saved.";
      } catch (err) {
        ok.textContent = `Not saved: ${err.message}`;
      }
    });
  },
};

function campaignRows(items, sortable) {
  if (!items.length) return `<p class="empty">No campaigns match.</p>`;
  const t = state.table;
  const cols = [["name", "Campaign"], ["platform", "Platform"], ["status", "Status"], ["spend", "Spend", 1], ["clicks", "Clicks", 1], ["ctr", "CTR", 1], ["cpm", "CPM", 1]];
  const head = cols.map(([k, label, num]) => {
    const arrow = sortable && t.sort === k ? (t.dir === "asc" ? " ↑" : " ↓") : "";
    const aria = sortable && t.sort === k ? ` aria-sort="${t.dir === "asc" ? "ascending" : "descending"}"` : "";
    return `<th class="${num ? "num" : ""}"${aria}>${sortable ? `<button data-sort="${k}">${label}${arrow}</button>` : label}</th>`;
  });
  return `<div class="scroll"><table><thead><tr>${head.join("")}</tr></thead><tbody>
    ${items.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.platform)}</td><td><span class="pill ${c.status === "active" ? "ok" : "warn"}">${esc(c.status)}</span></td><td class="num">${fmt.money(c.spend)}</td><td class="num">${nf.format(c.clicks)}</td><td class="num">${fmt.pct(c.ctr)}</td><td class="num">${fmt.money(c.cpm)}</td></tr>`).join("")}
  </tbody></table></div>`;
}

// ---------- router

async function render() {
  const route = (location.hash.replace("#/", "") || "overview").split("?")[0];
  const page = pages[route] ? route : "overview";
  document.querySelectorAll("[data-route]").forEach((a) => (a.dataset.route === page ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  $("#title").textContent = page[0].toUpperCase() + page.slice(1);
  $(".range").hidden = page === "users" || page === "settings";
  try {
    await pages[page]();
  } catch (err) {
    if (err.status === 401) return;
    view.innerHTML = `<p class="card empty">Could not load data: ${esc(err.message)}</p>`;
  }
}

async function start() {
  state.me = await request("/api/me");
  $("#who-name").textContent = state.me.name;
  $("#who-role").textContent = state.me.role;
  $("#who").hidden = false;
  if (state.me.role !== "admin") $('[data-route="settings"]').hidden = true;
  await render();
}

$("#days").value = String(state.days);
$("#days").addEventListener("change", (e) => {
  state.days = Number(e.target.value);
  localStorage.setItem("days", state.days);
  render();
});
$("#menu").addEventListener("click", () => {
  const open = $("#nav").classList.toggle("open");
  $("#menu").setAttribute("aria-expanded", String(open));
});
$("#nav").addEventListener("click", (e) => {
  if (e.target.closest("a")) $("#nav").classList.remove("open");
});
window.addEventListener("hashchange", () => {
  render();
  view.focus();
});
start().catch((err) => {
  if (err.status !== 401) view.innerHTML = `<p class="card empty">Could not load data: ${esc(err.message)}</p>`;
});
