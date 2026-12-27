(function () {
  "use strict";

  const vscode = acquireVsCodeApi();

  const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

  const ICONS = {
    bolt: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M13 6.5L8.5 13H12l-1 4.5L15.5 11H12l1-4.5z" fill="currentColor" stroke="none"/></svg>`,
    send: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`,
    pulse: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>`,
    flame: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
    save: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>`,
    trash: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    copy: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
    file: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`,
    download: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  };

  const state = {
    request: normalizeRequest(window.__INITIAL_REQUEST__ || {}),
    activeReqTab: "query",
    activeResTab: "empty",
    singleSubTab: "body",
    topSplitPct: 44,
    busy: false,
    busyLabel: "",
    singleResult: null,
    loadSummary: null,
    bpSteps: [],
    bpSummary: null,
    errorInfo: null,
    toast: null,
  };

  let toastTimer = null;

  function normalizeRequest(r) {
    return {
      id: r.id || "",
      name: r.name || "New Request",
      method: r.method || "GET",
      url: r.url || "http://localhost:3000/api",
      query: Array.isArray(r.query) && r.query.length ? r.query : [{ key: "", value: "", enabled: true }],
      headers: Array.isArray(r.headers) && r.headers.length ? r.headers : [{ key: "", value: "", enabled: true }],
      auth: Object.assign(
        {
          type: "none",
          bearerToken: "",
          basicUser: "",
          basicPass: "",
          apiKeyName: "X-API-Key",
          apiKeyValue: "",
          apiKeyIn: "header",
        },
        r.auth || {}
      ),
      bodyType: r.bodyType || "none",
      bodyText: r.bodyText || "",
      rawContentType: r.rawContentType || "text/plain",
      formParams: Array.isArray(r.formParams) && r.formParams.length ? r.formParams : [{ key: "", value: "", enabled: true }],
      load: Object.assign(
        {
          mode: "closed",
          concurrency: 20,
          rate: 100,
          duration: "10s",
          workers: "1",
          timeout: "10s",
          warmup: "0s",
          distribution: "uniform",
          honest: true,
          ttfb: false,
        },
        r.load || {}
      ),
      bp: Object.assign(
        {
          mode: "concurrency",
          start: 10,
          max: 100,
          step: 10,
          stepDuration: "5s",
          maxP95: 300,
          maxP99: "",
          maxErrorPct: 1,
          refine: true,
          tolerance: 2,
        },
        r.bp || {}
      ),
    };
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function showToast(text, level) {
    state.toast = { text, level: level || "info" };
    if (toastTimer) clearTimeout(toastTimer);
    renderToast();
    toastTimer = setTimeout(() => {
      state.toast = null;
      renderToast();
    }, 2800);
  }

  function renderToast() {
    const existing = document.getElementById("toast-el");
    if (existing) existing.remove();
    if (!state.toast) return;
    const div = document.createElement("div");
    div.id = "toast-el";
    div.className = `toast ${state.toast.level === "warn" ? "warn" : state.toast.level === "error" ? "error" : ""}`;
    div.textContent = state.toast.text;
    document.body.appendChild(div);
  }

  function updateBusyUi() {
    const pill = document.getElementById("status-pill");
    if (pill) {
      pill.innerHTML = state.busy
        ? `<span class="spinner"></span><span>${esc(state.busyLabel)}</span>`
        : "";
    }
    ["btn-send", "btn-load", "btn-break"].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = state.busy;
    });
  }

  function countActiveRows(rows) {
    return (rows || []).filter((r) => r.enabled !== false && (r.key || "").trim() !== "").length;
  }

  function updateReqTabBadge(tabKey, count) {
    const btn = document.querySelector(`[data-req-tab="${tabKey}"]`);
    if (!btn) return;
    const existing = btn.querySelector(".tab-badge");
    if (count > 0) {
      if (existing) {
        existing.textContent = String(count);
      } else {
        const span = document.createElement("span");
        span.className = "tab-badge";
        span.textContent = String(count);
        btn.appendChild(span);
      }
    } else if (existing) {
      existing.remove();
    }
  }

  function syncUrlFromQuery() {
    try {
      const u = new URL(state.request.url);
      const params = new URLSearchParams();
      for (const row of state.request.query) {
        const k = (row.key || "").trim();
        if (row.enabled !== false && k) {
          params.append(k, row.value ?? "");
        }
      }
      u.search = params.toString();
      state.request.url = u.toString();
      const urlInput = document.getElementById("url-input");
      if (urlInput) urlInput.value = state.request.url;
    } catch {
      // Ignore while user is mid-typing URL
    }
    updateReqTabBadge("query", countActiveRows(state.request.query));
  }

  function syncQueryFromUrl(newUrl) {
    try {
      const u = new URL(newUrl);
      const rows = [];
      u.searchParams.forEach((value, key) => {
        rows.push({ key, value, enabled: true });
      });
      rows.push({ key: "", value: "", enabled: true });
      state.request.query = rows;
      updateReqTabBadge("query", countActiveRows(state.request.query));
    } catch {
      // Ignore invalid URL while typing
    }
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatBodyPretty(body, contentType) {
    if (!body) return "(empty response body)";
    const trimmed = body.trim();
    const looksJson =
      (contentType || "").toLowerCase().includes("json") ||
      trimmed.startsWith("{") ||
      trimmed.startsWith("[");
    if (looksJson) {
      try {
        return JSON.stringify(JSON.parse(body), null, 2);
      } catch {
        return body;
      }
    }
    return body;
  }

  function renderKvTable(rows, tableKey, extrasHtml) {
    const trs = rows
      .map(
        (row, idx) => `
      <tr>
        <td style="width:32px;text-align:center;">
          <input type="checkbox" data-kv-check="${tableKey}" data-idx="${idx}" ${row.enabled !== false ? "checked" : ""} />
        </td>
        <td>
          <input type="text" data-kv-key="${tableKey}" data-idx="${idx}" value="${esc(row.key)}" placeholder="Key" />
        </td>
        <td>
          <input type="text" data-kv-val="${tableKey}" data-idx="${idx}" value="${esc(row.value)}" placeholder="Value" />
        </td>
        <td style="width:34px;text-align:center;">
          <button class="btn-ghost btn-sm" data-kv-del="${tableKey}" data-idx="${idx}" title="Remove row">${ICONS.trash}</button>
        </td>
      </tr>`
      )
      .join("");

    return `
      <table class="kv-table">
        <thead>
          <tr><th style="text-align:center;">On</th><th>Key</th><th>Value</th><th></th></tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
      <div class="kv-toolbar">
        <button class="btn-secondary btn-sm" data-kv-add="${tableKey}">+ Add Row</button>
        ${extrasHtml || ""}
      </div>
    `;
  }

  function renderReqTabBody() {
    const r = state.request;
    switch (state.activeReqTab) {
      case "query":
        return renderKvTable(
          r.query,
          "query",
          `<span class="muted">Auto-synced with URL query string</span>`
        );
      case "headers":
        return renderKvTable(
          r.headers,
          "headers",
          `<button class="btn-secondary btn-sm" id="preset-json">+ JSON Content-Type</button>
           <button class="btn-secondary btn-sm" id="preset-accept">+ Accept: application/json</button>`
        );
      case "auth": {
        const a = r.auth;
        return `
          <div class="radio-row">
            ${[
              ["none", "None"],
              ["bearer", "Bearer Token"],
              ["basic", "Basic Auth"],
              ["apikey", "API Key"],
            ]
              .map(
                ([t, label]) =>
                  `<label><input type="radio" name="authType" value="${t}" ${a.type === t ? "checked" : ""} /> ${label}</label>`
              )
              .join("")}
          </div>
          ${
            a.type === "bearer"
              ? `<div class="field" style="max-width:520px;">
                   <label for="auth-bearer">Bearer Token</label>
                   <input type="text" class="mono" id="auth-bearer" value="${esc(a.bearerToken)}" placeholder="eyJhbGciOi..." />
                 </div>`
              : a.type === "basic"
              ? `<div class="form-grid" style="max-width:520px;">
                   <div class="field"><label for="auth-user">Username</label><input type="text" id="auth-user" value="${esc(a.basicUser)}" /></div>
                   <div class="field"><label for="auth-pass">Password</label><input type="password" id="auth-pass" value="${esc(a.basicPass)}" /></div>
                 </div>`
              : a.type === "apikey"
              ? `<div class="form-grid" style="max-width:620px;">
                   <div class="field"><label for="auth-key-name">Key Name</label><input type="text" class="mono" id="auth-key-name" value="${esc(a.apiKeyName)}" /></div>
                   <div class="field"><label for="auth-key-val">Value</label><input type="text" class="mono" id="auth-key-val" value="${esc(a.apiKeyValue)}" /></div>
                   <div class="field"><label for="auth-key-in">Add To</label>
                     <select id="auth-key-in">
                       <option value="header" ${a.apiKeyIn !== "query" ? "selected" : ""}>Header</option>
                       <option value="query" ${a.apiKeyIn === "query" ? "selected" : ""}>Query Param</option>
                     </select>
                   </div>
                 </div>`
              : `<div class="muted">No authentication header or query parameter will be added automatically.</div>`
          }
        `;
      }
      case "body": {
        const isNoBodyMethod = r.method === "GET" || r.method === "HEAD";
        return `
          <div class="body-wrap">
            ${isNoBodyMethod ? `<div class="banner warn"><strong>${esc(r.method)}</strong> requests normally do not send a body (it will be omitted on send).</div>` : ""}
            <div class="radio-row">
              ${[
                ["none", "None"],
                ["json", "JSON"],
                ["raw", "Text / Raw"],
                ["form", "Form URL-Encoded"],
              ]
                .map(
                  ([val, label]) =>
                    `<label><input type="radio" name="bodyType" value="${val}" ${r.bodyType === val ? "checked" : ""} /> ${label}</label>`
                )
                .join("")}
              ${
                r.bodyType === "json"
                  ? `<button class="btn-secondary btn-sm" id="btn-format-json" style="margin-left:auto;">Format JSON</button>`
                  : r.bodyType === "raw"
                  ? `<select id="raw-ct" style="margin-left:auto;padding:4px 8px;font-size:12px;">
                       <option value="text/plain" ${r.rawContentType === "text/plain" ? "selected" : ""}>text/plain</option>
                       <option value="application/xml" ${r.rawContentType === "application/xml" ? "selected" : ""}>application/xml</option>
                       <option value="text/html" ${r.rawContentType === "text/html" ? "selected" : ""}>text/html</option>
                     </select>`
                  : ""
              }
            </div>
            ${
              r.bodyType === "none"
                ? `<div class="muted">This request does not have a body.</div>`
                : r.bodyType === "form"
                ? renderKvTable(r.formParams, "formParams", `<span class="muted">Sent as application/x-www-form-urlencoded</span>`)
                : `<textarea class="body-editor" id="body-editor" spellcheck="false" placeholder='${r.bodyType === "json" ? '{\n  "hello": "world"\n}' : "Enter request body..."}'>${esc(r.bodyText)}</textarea>`
            }
          </div>
        `;
      }
      case "load": {
        const l = r.load;
        return `
          <div class="form-grid">
            <div class="field">
              <label for="load-mode">Arrival Model</label>
              <select id="load-mode">
                <option value="closed" ${l.mode !== "open" ? "selected" : ""}>Closed (Concurrency)</option>
                <option value="open" ${l.mode === "open" ? "selected" : ""}>Open (Target Req/s)</option>
              </select>
            </div>
            ${
              l.mode === "open"
                ? `<div class="field">
                     <label for="load-rate">Target Rate (req/s)</label>
                     <input type="number" class="tabular" id="load-rate" min="1" value="${esc(l.rate)}" />
                   </div>
                   <div class="field">
                     <label for="load-dist">Distribution</label>
                     <select id="load-dist">
                       <option value="uniform" ${l.distribution !== "poisson" ? "selected" : ""}>Uniform</option>
                       <option value="poisson" ${l.distribution === "poisson" ? "selected" : ""}>Poisson</option>
                     </select>
                   </div>`
                : `<div class="field">
                     <label for="load-conc">Concurrency (connections)</label>
                     <input type="number" class="tabular" id="load-conc" min="1" value="${esc(l.concurrency)}" />
                   </div>`
            }
            <div class="field">
              <label for="load-dur">Duration</label>
              <input type="text" class="mono" id="load-dur" value="${esc(l.duration)}" placeholder="10s" />
            </div>
            <div class="field">
              <label for="load-workers">Workers</label>
              <select id="load-workers">
                ${["1", "2", "4", "8", "auto"]
                  .map((w) => `<option value="${w}" ${String(l.workers) === w ? "selected" : ""}>${w}</option>`)
                  .join("")}
              </select>
            </div>
            <div class="field">
              <label for="load-timeout">Timeout</label>
              <input type="text" class="mono" id="load-timeout" value="${esc(l.timeout)}" placeholder="10s" />
            </div>
            <div class="field">
              <label for="load-warmup">Warmup</label>
              <input type="text" class="mono" id="load-warmup" value="${esc(l.warmup)}" placeholder="0s" />
            </div>
          </div>
          <div class="checkbox-row">
            <label><input type="checkbox" id="load-honest" ${l.honest ? "checked" : ""} /> Honest Latency (Coordinated Omission correction)</label>
            <label><input type="checkbox" id="load-ttfb" ${l.ttfb ? "checked" : ""} /> Track TTFB (Time To First Byte)</label>
          </div>
        `;
      }
      case "break": {
        const b = r.bp;
        return `
          <div class="form-grid">
            <div class="field">
              <label for="bp-mode">Load Dimension</label>
              <select id="bp-mode">
                <option value="concurrency" ${b.mode !== "rate" ? "selected" : ""}>Concurrency</option>
                <option value="rate" ${b.mode === "rate" ? "selected" : ""}>Rate (req/s)</option>
              </select>
            </div>
            <div class="field"><label for="bp-start">Start</label><input type="number" class="tabular" id="bp-start" min="1" value="${esc(b.start)}" /></div>
            <div class="field"><label for="bp-max">Max</label><input type="number" class="tabular" id="bp-max" min="1" value="${esc(b.max)}" /></div>
            <div class="field"><label for="bp-step">Step</label><input type="number" class="tabular" id="bp-step" min="1" value="${esc(b.step)}" /></div>
            <div class="field"><label for="bp-dur">Step Duration</label><input type="text" class="mono" id="bp-dur" value="${esc(b.stepDuration)}" placeholder="5s" /></div>
            <div class="field"><label for="bp-p95">Max p95 (ms)</label><input type="number" class="tabular" id="bp-p95" min="1" value="${esc(b.maxP95)}" /></div>
            <div class="field"><label for="bp-p99">Max p99 (ms, optional)</label><input type="number" class="tabular" id="bp-p99" min="1" value="${esc(b.maxP99)}" placeholder="e.g. 500" /></div>
            <div class="field"><label for="bp-err">Max Error Rate (%)</label><input type="number" class="tabular" id="bp-err" min="0" step="0.1" value="${esc(b.maxErrorPct)}" /></div>
            <div class="field"><label for="bp-tol">Refinement Tolerance</label><input type="number" class="tabular" id="bp-tol" min="1" value="${esc(b.tolerance)}" /></div>
          </div>
          <div class="checkbox-row">
            <label><input type="checkbox" id="bp-refine" ${b.refine !== false ? "checked" : ""} /> Binary Search Refinement (narrow exact capacity)</label>
          </div>
        `;
      }
      default:
        return "";
    }
  }

  function renderLatencySvg(series) {
    if (!Array.isArray(series) || series.length < 2) {
      return `<div class="muted">Not enough time-series points to draw chart.</div>`;
    }
    const w = 680;
    const h = 156;
    const padL = 52;
    const padR = 16;
    const padT = 14;
    const padB = 26;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxVal = Math.max(...series.map((p) => p.p95), 10);
    const coords = series.map((p, i) => ({
      x: padL + (i / (series.length - 1)) * plotW,
      y: padT + plotH - (p.p95 / maxVal) * plotH,
      p,
    }));
    const poly = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
    const baseY = padT + plotH;
    const area = `${padL},${baseY} ${poly} ${coords[coords.length - 1].x.toFixed(1)},${baseY}`;

    const midY = padT + plotH / 2;
    return `
      <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:156px;display:block;">
        <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="var(--ls-border-subtle)" stroke-dasharray="3,3" stroke-width="1" />
        <line x1="${padL}" y1="${midY}" x2="${w - padR}" y2="${midY}" stroke="var(--ls-border-subtle)" stroke-dasharray="3,3" stroke-width="1" />
        <line x1="${padL}" y1="${baseY}" x2="${w - padR}" y2="${baseY}" stroke="var(--ls-border)" stroke-width="1" />
        <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${baseY}" stroke="var(--ls-border)" stroke-width="1" />
        <polygon points="${area}" fill="rgba(2, 132, 199, 0.16)" />
        <polyline points="${poly}" fill="none" stroke="var(--ls-teal)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
        ${coords.length <= 30 ? coords.map((c) => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="2.8" fill="var(--ls-teal)" />`).join("") : ""}
        <text x="${padL - 8}" y="${padT + 4}" text-anchor="end" font-size="11.5" font-family="var(--ls-font-mono)" fill="var(--ls-muted)">${maxVal.toFixed(0)}ms</text>
        <text x="${padL - 8}" y="${midY + 4}" text-anchor="end" font-size="11.5" font-family="var(--ls-font-mono)" fill="var(--ls-muted)">${(maxVal / 2).toFixed(0)}ms</text>
        <text x="${padL - 8}" y="${baseY + 4}" text-anchor="end" font-size="11.5" font-family="var(--ls-font-mono)" fill="var(--ls-muted)">0</text>
        <text x="${padL}" y="${h - 6}" font-size="11.5" font-family="var(--ls-font-mono)" fill="var(--ls-muted)">${series[0].t}s</text>
        <text x="${w - padR}" y="${h - 6}" text-anchor="end" font-size="11.5" font-family="var(--ls-font-mono)" fill="var(--ls-muted)">${series[series.length - 1].t}s</text>
      </svg>
    `;
  }

  function renderResultPanel() {
    if (state.activeResTab === "error" && state.errorInfo) {
      return `
        <div class="tabs"><button class="tab active">Error</button></div>
        <div class="tab-content">
          <div class="banner err"><strong>Request failed:</strong> ${esc(state.errorInfo.error)}</div>
        </div>
      `;
    }

    if (state.activeResTab === "single" && state.singleResult) {
      const res = state.singleResult;
      const badgeCls = res.status >= 200 && res.status < 300 ? "badge-ok" : res.status >= 400 ? "badge-err" : "badge-warn";
      const pretty = formatBodyPretty(res.body, res.contentType);

      return `
        <div class="tabs">
          <button class="tab ${state.singleSubTab === "body" ? "active" : ""}" data-sub-tab="body">Body</button>
          <button class="tab ${state.singleSubTab === "headers" ? "active" : ""}" data-sub-tab="headers">
            Headers <span class="tab-badge">${res.headers.length}</span>
          </button>
          <div class="res-meta">
            <span class="badge ${badgeCls}">${esc(res.status)} ${esc(res.statusText)}</span>
            <span class="mono">${res.elapsedMs.toFixed(0)} ms</span>
            <span class="muted mono">${formatBytes(res.sizeBytes)}</span>
          </div>
        </div>
        <div class="tab-content">
          ${
            state.singleSubTab === "body"
              ? `<div class="actions-bar">
                   <button class="btn-secondary btn-sm" id="btn-copy-body">${ICONS.copy} Copy Body</button>
                 </div>
                 <pre class="response-pre">${esc(pretty)}</pre>`
              : `<div class="table-wrap">
                   <table class="data-table">
                     <thead><tr><th>Header</th><th>Value</th></tr></thead>
                     <tbody>
                       ${res.headers.map((h) => `<tr><td style="font-weight:600;">${esc(h.key)}</td><td style="white-space:normal;word-break:break-word;">${esc(h.value)}</td></tr>`).join("")}
                     </tbody>
                   </table>
                 </div>`
          }
        </div>
      `;
    }

    if (state.activeResTab === "load" && state.loadSummary) {
      const s = state.loadSummary;
      const statusEntries = Object.entries(s.statusCodes || {});
      const hasBreakdown = Boolean(s.serviceTime || s.queueDelay || s.ttfb);

      return `
        <div class="tabs">
          <button class="tab active">Load Test Report</button>
          <div class="res-meta">
            <span class="badge ${s.errorRate > 0.01 ? "badge-err" : "badge-ok"}">
              ${s.errorRate > 0.01 ? "HIGH ERRORS" : "COMPLETE"}
            </span>
            <span class="mono">${s.durationSec.toFixed(1)}s</span>
            <span class="muted">${esc(s.workerCount || 1)} worker(s)</span>
          </div>
        </div>
        <div class="tab-content">
          <div class="actions-bar">
            <button class="btn-primary btn-sm" id="btn-open-html">${ICONS.file} Open HTML Report</button>
            <button class="btn-secondary btn-sm" id="btn-export-pdf">${ICONS.download} Export PDF</button>
            <button class="btn-secondary btn-sm" id="btn-export-json">${ICONS.download} Export JSON</button>
          </div>
          <div class="kpi-grid">
            <div class="kpi"><div class="kpi-label">Throughput</div><div class="kpi-val">${s.rps.toFixed(1)} <span class="kpi-unit">req/s</span></div></div>
            <div class="kpi"><div class="kpi-label">Total Reqs</div><div class="kpi-val">${s.totalRequests.toLocaleString()}</div></div>
            <div class="kpi"><div class="kpi-label">p50 Latency</div><div class="kpi-val">${s.p50.toFixed(1)} <span class="kpi-unit">ms</span></div></div>
            <div class="kpi"><div class="kpi-label">p95 Latency</div><div class="kpi-val" style="color:var(--ls-teal);">${s.p95.toFixed(1)} <span class="kpi-unit">ms</span></div></div>
            <div class="kpi"><div class="kpi-label">p99 Latency</div><div class="kpi-val" style="color:var(--ls-amber);">${s.p99.toFixed(1)} <span class="kpi-unit">ms</span></div></div>
            <div class="kpi"><div class="kpi-label">Error Rate</div><div class="kpi-val" style="color:${s.errorRate > 0 ? "var(--ls-red)" : "var(--ls-green)"};">${(s.errorRate * 100).toFixed(2)}%</div></div>
          </div>
          <div class="results-grid">
            <div class="chart-box">
              <div class="chart-title">p95 Latency Over Time</div>
              ${renderLatencySvg(s.series)}
            </div>
            <div class="chart-box" style="display:flex;flex-direction:column;gap:14px;">
              ${
                hasBreakdown
                  ? `<div>
                       <div class="chart-title">Latency Breakdown (ms)</div>
                       <table class="data-table">
                         <thead><tr><th>Metric</th><th class="num">p50</th><th class="num">p95</th><th class="num">p99</th></tr></thead>
                         <tbody>
                           ${s.serviceTime ? `<tr><td>Service</td><td class="num">${s.serviceTime.p50.toFixed(1)}</td><td class="num">${s.serviceTime.p95.toFixed(1)}</td><td class="num">${s.serviceTime.p99.toFixed(1)}</td></tr>` : ""}
                           ${s.queueDelay ? `<tr><td>Queue (CO)</td><td class="num">${s.queueDelay.p50.toFixed(1)}</td><td class="num">${s.queueDelay.p95.toFixed(1)}</td><td class="num">${s.queueDelay.p99.toFixed(1)}</td></tr>` : ""}
                           ${s.ttfb ? `<tr><td>TTFB</td><td class="num">${s.ttfb.p50.toFixed(1)}</td><td class="num">${s.ttfb.p95.toFixed(1)}</td><td class="num">${s.ttfb.p99.toFixed(1)}</td></tr>` : ""}
                         </tbody>
                       </table>
                     </div>`
                  : ""
              }
              <div>
                <div class="chart-title">Status Codes</div>
                <div class="inline-flex">
                  ${statusEntries.length
                    ? statusEntries
                        .map(
                          ([code, count]) =>
                            `<span class="badge ${Number(code) >= 400 ? "badge-err" : "badge-ok"}">${esc(code)}: ${Number(count).toLocaleString()}</span>`
                        )
                        .join("")
                    : `<span class="muted">No HTTP responses recorded</span>`}
                  ${s.networkErrors ? `<span class="badge badge-err">Network Errors: ${s.networkErrors}</span>` : ""}
                </div>
              </div>
            </div>
          </div>
          ${
            Array.isArray(s.selfCheckWarnings) && s.selfCheckWarnings.length
              ? `<div class="banner warn" style="margin-top:12px;">${s.selfCheckWarnings.map((w) => `<div>Warning: ${esc(w)}</div>`).join("")}</div>`
              : ""
          }
        </div>
      `;
    }

    if (state.activeResTab === "break") {
      const bp = state.bpSummary;
      const rows = state.bpSteps
        .map(
          (st) => `
        <tr>
          <td>${st.isRefinement ? `Refine #${st.stepIndex}` : `Step #${st.stepIndex}`}</td>
          <td class="num">${st.load}</td>
          <td class="num">${st.rps.toFixed(1)}</td>
          <td class="num">${st.p50.toFixed(1)}ms</td>
          <td class="num">${st.p95.toFixed(1)}ms</td>
          <td class="num">${st.p99.toFixed(1)}ms</td>
          <td class="num">${(st.errorRate * 100).toFixed(2)}%</td>
          <td><span class="badge ${st.status === "PASS" ? "badge-ok" : "badge-err"}">${esc(st.status)}</span></td>
        </tr>`
        )
        .join("");

      return `
        <div class="tabs">
          <button class="tab active">Breaking-Point Results</button>
          <div class="res-meta">
            <span class="badge ${bp ? (bp.breached ? "badge-warn" : "badge-ok") : "badge-info"}">
              ${bp ? (bp.breached ? "BREACHED" : "SAFE") : "RUNNING..."}
            </span>
          </div>
        </div>
        <div class="tab-content">
          ${
            bp
              ? `<div class="actions-bar">
                   <button class="btn-secondary btn-sm" id="btn-export-bp-json">${ICONS.download} Export JSON</button>
                 </div>
                 <div class="banner ${bp.breached ? "warn" : "ok"}">
                   ${
                     bp.breached
                       ? `<strong>Maximum Safe Capacity: ${esc(bp.safeCapacity ?? "below start")} ${bp.mode === "rate" ? "req/s" : "connections"}</strong> — Breached at ${esc(bp.breakingPoint)} (${esc(bp.breachReason || "SLA exceeded")})`
                       : `<strong>No breach detected</strong> up to ${esc(bp.max)} ${bp.mode === "rate" ? "req/s" : "connections"}.`
                   }
                 </div>`
              : ""
          }
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr><th>Step</th><th class="num">Load</th><th class="num">Req/s</th><th class="num">p50</th><th class="num">p95</th><th class="num">p99</th><th class="num">Errors</th><th>Status</th></tr>
              </thead>
              <tbody>
                ${rows || `<tr><td colspan="8" class="muted" style="text-align:center;padding:18px;">Waiting for first step...</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    return `
      <div class="tabs"><button class="tab active">Response</button></div>
      <div class="tab-content">
        <div class="empty-state">
          Configure your request above — method, URL, headers, auth, and body — then choose:<br />
          <strong>Send</strong> for a quick response &nbsp;·&nbsp;
          <strong>Load Test</strong> for a LoadScope benchmark &nbsp;·&nbsp;
          <strong>Find Break</strong> for automated capacity detection.<br />
          <span class="muted">Shortcuts: <strong>Enter</strong> in URL or <strong>Ctrl+Enter</strong> to Send · <strong>Ctrl+S</strong> to Save</span>
        </div>
      </div>
    `;
  }

  function render() {
    const app = document.getElementById("app");
    const r = state.request;
    const qCount = countActiveRows(r.query);
    const hCount = countActiveRows(r.headers);

    app.innerHTML = `
      <div class="layout">
        <div class="header">
          <div class="title-row">
            <span class="brand">${ICONS.bolt} LoadScope</span>
            <input type="text" id="req-name" class="name-input" value="${esc(r.name)}" placeholder="Request name" />
            <button class="btn-secondary btn-sm" id="btn-save">${ICONS.save} Save</button>
            <div class="status-pill" id="status-pill">
              ${state.busy ? `<span class="spinner"></span><span>${esc(state.busyLabel)}</span>` : ""}
            </div>
          </div>
          <div class="url-bar">
            <select id="method-select" class="method-select method-${esc(r.method)}" aria-label="HTTP Method">
              ${METHODS.map((m) => `<option value="${m}" ${r.method === m ? "selected" : ""}>${m}</option>`).join("")}
            </select>
            <input type="text" id="url-input" class="url-input" value="${esc(r.url)}" placeholder="https://api.example.com/endpoint" spellcheck="false" />
            <div class="action-group">
              <button class="btn-primary" id="btn-send" ${state.busy ? "disabled" : ""}>${ICONS.send} Send</button>
              <button class="btn-load" id="btn-load" ${state.busy ? "disabled" : ""}>${ICONS.pulse} Load Test</button>
              <button class="btn-break" id="btn-break" ${state.busy ? "disabled" : ""}>${ICONS.flame} Find Break</button>
            </div>
          </div>
        </div>

        <div class="main-split" id="main-split">
          <div class="section-top" id="section-top" style="flex: 0 0 ${state.topSplitPct}%;">
            <div class="tabs">
              ${[
                ["query", "Query", qCount],
                ["headers", "Headers", hCount],
                ["auth", "Auth", r.auth.type !== "none" ? 1 : 0],
                ["body", "Body", r.bodyType !== "none" ? 1 : 0],
                ["load", "Load Config", 0],
                ["break", "Breaking Point", 0],
              ]
                .map(
                  ([key, label, count]) =>
                    `<button class="tab ${state.activeReqTab === key ? "active" : ""}" data-req-tab="${key}">
                       ${label}${count ? `<span class="tab-badge">${count}</span>` : ""}
                     </button>`
                )
                .join("")}
            </div>
            <div class="tab-content" id="req-tab-content">
              ${renderReqTabBody()}
            </div>
          </div>

          <div class="split-divider" id="split-divider" title="Drag to resize panels"></div>

          <div class="section-bottom" id="res-panel">
            ${renderResultPanel()}
          </div>
        </div>
      </div>
    `;

    bindEvents();
    renderToast();
  }

  function bindSplitResize() {
    const divider = document.getElementById("split-divider");
    const container = document.getElementById("main-split");
    const topPane = document.getElementById("section-top");
    if (!divider || !container || !topPane) return;

    divider.onmousedown = (startEvent) => {
      startEvent.preventDefault();
      divider.classList.add("dragging");
      const rect = container.getBoundingClientRect();

      const onMove = (e) => {
        const pct = ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 100;
        const clamped = Math.max(22, Math.min(72, pct));
        state.topSplitPct = clamped;
        topPane.style.flex = `0 0 ${clamped}%`;
      };

      const onUp = () => {
        divider.classList.remove("dragging");
        window.removeEventListener("mousemove", onMove);
        window.removeEventListener("mouseup", onUp);
      };

      window.addEventListener("mousemove", onMove);
      window.addEventListener("mouseup", onUp);
    };
  }

  function bindEvents() {
    const r = state.request;
    bindSplitResize();

    const nameEl = document.getElementById("req-name");
    if (nameEl) nameEl.oninput = (e) => (r.name = e.target.value);

    const methodEl = document.getElementById("method-select");
    if (methodEl) {
      methodEl.onchange = (e) => {
        r.method = e.target.value;
        methodEl.className = `method-select method-${r.method}`;
        if (state.activeReqTab === "body") render();
      };
    }

    const urlEl = document.getElementById("url-input");
    if (urlEl) {
      urlEl.oninput = (e) => {
        r.url = e.target.value;
        syncQueryFromUrl(r.url);
      };
      urlEl.onkeydown = (e) => {
        if (e.key === "Enter" && !state.busy) {
          vscode.postMessage({ type: "sendSingle", request: r });
        }
      };
    }

    const on = (id, fn) => {
      const el = document.getElementById(id);
      if (el) el.onclick = fn;
    };

    on("btn-save", () => vscode.postMessage({ type: "saveRequest", request: r }));
    on("btn-send", () => vscode.postMessage({ type: "sendSingle", request: r }));
    on("btn-load", () => vscode.postMessage({ type: "runLoad", request: r }));
    on("btn-break", () => vscode.postMessage({ type: "runBreakpoint", request: r }));
    on("btn-open-html", () => vscode.postMessage({ type: "openHtmlReport" }));
    on("btn-export-pdf", () => vscode.postMessage({ type: "exportPdf" }));
    on("btn-export-json", () => vscode.postMessage({ type: "exportJson", source: "load" }));
    on("btn-export-bp-json", () => vscode.postMessage({ type: "exportJson", source: "break" }));

    on("btn-copy-body", () => {
      if (state.singleResult && navigator.clipboard) {
        navigator.clipboard.writeText(formatBodyPretty(state.singleResult.body, state.singleResult.contentType));
        showToast("Response body copied.");
      }
    });

    on("preset-json", () => {
      r.headers.unshift({ key: "Content-Type", value: "application/json", enabled: true });
      render();
    });
    on("preset-accept", () => {
      r.headers.unshift({ key: "Accept", value: "application/json", enabled: true });
      render();
    });

    on("btn-format-json", () => {
      try {
        r.bodyText = JSON.stringify(JSON.parse(r.bodyText || "{}"), null, 2);
        render();
        showToast("JSON formatted.");
      } catch (err) {
        showToast(`Invalid JSON: ${err.message}`, "error");
      }
    });

    document.querySelectorAll("[data-req-tab]").forEach((btn) => {
      btn.onclick = () => {
        state.activeReqTab = btn.getAttribute("data-req-tab");
        render();
      };
    });

    document.querySelectorAll("[data-sub-tab]").forEach((btn) => {
      btn.onclick = () => {
        state.singleSubTab = btn.getAttribute("data-sub-tab");
        render();
      };
    });

    // KV tables
    document.querySelectorAll("[data-kv-check]").forEach((el) => {
      el.onchange = () => {
        const key = el.getAttribute("data-kv-check");
        const idx = Number(el.getAttribute("data-idx"));
        r[key][idx].enabled = el.checked;
        if (key === "query") syncUrlFromQuery();
        if (key === "headers") updateReqTabBadge("headers", countActiveRows(r.headers));
      };
    });
    document.querySelectorAll("[data-kv-key]").forEach((el) => {
      el.oninput = () => {
        const key = el.getAttribute("data-kv-key");
        const idx = Number(el.getAttribute("data-idx"));
        r[key][idx].key = el.value;
        if (key === "query") syncUrlFromQuery();
        if (key === "headers") updateReqTabBadge("headers", countActiveRows(r.headers));
      };
    });
    document.querySelectorAll("[data-kv-val]").forEach((el) => {
      el.oninput = () => {
        const key = el.getAttribute("data-kv-val");
        const idx = Number(el.getAttribute("data-idx"));
        r[key][idx].value = el.value;
        if (key === "query") syncUrlFromQuery();
      };
    });
    document.querySelectorAll("[data-kv-del]").forEach((el) => {
      el.onclick = () => {
        const key = el.getAttribute("data-kv-del");
        const idx = Number(el.getAttribute("data-idx"));
        r[key].splice(idx, 1);
        if (r[key].length === 0) r[key].push({ key: "", value: "", enabled: true });
        if (key === "query") syncUrlFromQuery();
        render();
      };
    });
    document.querySelectorAll("[data-kv-add]").forEach((el) => {
      el.onclick = () => {
        const key = el.getAttribute("data-kv-add");
        r[key].push({ key: "", value: "", enabled: true });
        render();
      };
    });

    // Auth
    document.querySelectorAll('input[name="authType"]').forEach((el) => {
      el.onchange = () => {
        r.auth.type = el.value;
        render();
      };
    });
    bindInput("auth-bearer", (v) => (r.auth.bearerToken = v));
    bindInput("auth-user", (v) => (r.auth.basicUser = v));
    bindInput("auth-pass", (v) => (r.auth.basicPass = v));
    bindInput("auth-key-name", (v) => (r.auth.apiKeyName = v));
    bindInput("auth-key-val", (v) => (r.auth.apiKeyValue = v));
    bindSelect("auth-key-in", (v) => (r.auth.apiKeyIn = v));

    // Body
    document.querySelectorAll('input[name="bodyType"]').forEach((el) => {
      el.onchange = () => {
        r.bodyType = el.value;
        render();
      };
    });
    bindInput("body-editor", (v) => (r.bodyText = v));
    bindSelect("raw-ct", (v) => (r.rawContentType = v));

    // Load config
    bindSelect("load-mode", (v) => {
      r.load.mode = v;
      render();
    });
    bindInput("load-conc", (v) => (r.load.concurrency = Number(v) || 1));
    bindInput("load-rate", (v) => (r.load.rate = Number(v) || 1));
    bindSelect("load-dist", (v) => (r.load.distribution = v));
    bindInput("load-dur", (v) => (r.load.duration = v));
    bindSelect("load-workers", (v) => (r.load.workers = v));
    bindInput("load-timeout", (v) => (r.load.timeout = v));
    bindInput("load-warmup", (v) => (r.load.warmup = v));
    bindCheck("load-honest", (v) => (r.load.honest = v));
    bindCheck("load-ttfb", (v) => (r.load.ttfb = v));

    // Breaking-point config
    bindSelect("bp-mode", (v) => (r.bp.mode = v));
    bindInput("bp-start", (v) => (r.bp.start = Number(v) || 1));
    bindInput("bp-max", (v) => (r.bp.max = Number(v) || 1));
    bindInput("bp-step", (v) => (r.bp.step = Number(v) || 1));
    bindInput("bp-dur", (v) => (r.bp.stepDuration = v));
    bindInput("bp-p95", (v) => (r.bp.maxP95 = v));
    bindInput("bp-p99", (v) => (r.bp.maxP99 = v));
    bindInput("bp-err", (v) => (r.bp.maxErrorPct = v));
    bindInput("bp-tol", (v) => (r.bp.tolerance = Number(v) || 1));
    bindCheck("bp-refine", (v) => (r.bp.refine = v));
  }

  function bindInput(id, setter) {
    const el = document.getElementById(id);
    if (el) el.oninput = (e) => setter(e.target.value);
  }
  function bindSelect(id, setter) {
    const el = document.getElementById(id);
    if (el) el.onchange = (e) => setter(e.target.value);
  }
  function bindCheck(id, setter) {
    const el = document.getElementById(id);
    if (el) el.onchange = (e) => setter(e.target.checked);
  }

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      vscode.postMessage({ type: "saveRequest", request: state.request });
    } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !state.busy) {
      e.preventDefault();
      vscode.postMessage({ type: "sendSingle", request: state.request });
    }
  });

  window.addEventListener("message", (event) => {
    const msg = event.data;
    if (!msg) return;

    if (msg.type === "status") {
      state.busy = Boolean(msg.busy);
      state.busyLabel = msg.label || "";
      updateBusyUi();
      return;
    }

    if (msg.type === "toast") {
      showToast(msg.text, msg.level);
      return;
    }

    if (msg.type === "singleResult") {
      state.singleResult = msg.result;
      state.activeResTab = "single";
      state.singleSubTab = "body";
      render();
      return;
    }

    if (msg.type === "loadResult") {
      state.loadSummary = msg.summary;
      state.activeResTab = "load";
      render();
      return;
    }

    if (msg.type === "bpReset") {
      state.bpSteps = [];
      state.bpSummary = null;
      state.activeResTab = "break";
      render();
      return;
    }

    if (msg.type === "bpStep") {
      state.bpSteps.push(msg.step);
      state.activeResTab = "break";
      const resPanel = document.getElementById("res-panel");
      if (resPanel) {
        resPanel.innerHTML = renderResultPanel();
        const exportBtn = document.getElementById("btn-export-bp-json");
        if (exportBtn) exportBtn.onclick = () => vscode.postMessage({ type: "exportJson", source: "break" });
      } else {
        render();
      }
      return;
    }

    if (msg.type === "bpResult") {
      state.bpSummary = msg.summary;
      state.activeResTab = "break";
      render();
      return;
    }

    if (msg.type === "runError") {
      state.errorInfo = { kind: msg.kind, error: msg.error };
      state.activeResTab = "error";
      render();
    }
  });

  render();
})();
