"use strict";

const vscode = require("vscode");
const path = require("node:path");
const fs = require("node:fs");
const crypto = require("node:crypto");
const { pathToFileURL } = require("node:url");

const SAVED_KEY = "loadscope.savedRequests";
const HISTORY_KEY = "loadscope.history";
const MAX_HISTORY = 30;

let cachedLoadScope = null;

/**
 * Loads the compiled LoadScope ESM module dynamically.
 */
async function getLoadScope(extensionPath) {
  if (cachedLoadScope) return cachedLoadScope;

  const configPath = vscode.workspace.getConfiguration("loadscope").get("distPath", "").trim();
  const candidates = [];

  if (configPath) {
    candidates.push(path.resolve(configPath));
  }
  // Prefer bundled standalone engine inside packaged .vsix
  candidates.push(path.join(extensionPath, "engine", "index.js"));
  // Dev fallback when running directly inside the LoadScope monorepo
  candidates.push(path.resolve(extensionPath, "..", "dist", "index.js"));

  const workspaceFolders = vscode.workspace.workspaceFolders || [];
  for (const folder of workspaceFolders) {
    candidates.push(path.join(folder.uri.fsPath, "dist", "index.js"));
    candidates.push(path.join(folder.uri.fsPath, "node_modules", "loadscope", "dist", "index.js"));
  }

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      cachedLoadScope = await import(pathToFileURL(candidate).href);
      return cachedLoadScope;
    }
  }

  try {
    cachedLoadScope = await import("loadscope");
    return cachedLoadScope;
  } catch {
    throw new Error(
      'Could not find LoadScope engine (dist/index.js). Run "npm run build" in the LoadScope repo, or set "loadscope.distPath" in VS Code Settings.'
    );
  }
}

function getNonce() {
  return crypto.randomBytes(16).toString("base64");
}

function generateId() {
  return crypto.randomBytes(6).toString("hex");
}

function createDefaultRequest() {
  return {
    id: generateId(),
    name: "New Request",
    method: "GET",
    url: "http://localhost:3000/api",
    query: [{ key: "", value: "", enabled: true }],
    headers: [{ key: "", value: "", enabled: true }],
    auth: {
      type: "none",
      bearerToken: "",
      basicUser: "",
      basicPass: "",
      apiKeyName: "X-API-Key",
      apiKeyValue: "",
      apiKeyIn: "header",
    },
    bodyType: "none",
    bodyText: "",
    rawContentType: "text/plain",
    formParams: [{ key: "", value: "", enabled: true }],
    load: {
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
    bp: {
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
  };
}

/**
 * Resolves final URL, headers, and body from a request form payload.
 */
function buildRequestConfig(req) {
  const rawUrl = (req.url || "").trim();
  if (!rawUrl) {
    throw new Error("Please enter a target URL (e.g. http://localhost:3000/api).");
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL: "${rawUrl}". Make sure it starts with http:// or https://`);
  }

  // Apply query params (replace existing with enabled rows if any key present)
  const queryRows = Array.isArray(req.query) ? req.query : [];
  const hasEnabledQuery = queryRows.some((r) => r.enabled !== false && (r.key || "").trim() !== "");
  if (hasEnabledQuery) {
    const newParams = new URLSearchParams();
    for (const row of queryRows) {
      const k = (row.key || "").trim();
      if (row.enabled !== false && k) {
        newParams.append(k, row.value ?? "");
      }
    }
    parsedUrl.search = newParams.toString();
  }

  // Build headers
  const headers = {};
  const headerRows = Array.isArray(req.headers) ? req.headers : [];
  for (const row of headerRows) {
    const k = (row.key || "").trim();
    if (row.enabled !== false && k) {
      headers[k] = String(row.value ?? "");
    }
  }

  const hasHeader = (name) =>
    Object.keys(headers).some((k) => k.toLowerCase() === name.toLowerCase());

  // Apply Auth
  const auth = req.auth || { type: "none" };
  if (auth.type === "bearer" && auth.bearerToken) {
    if (!hasHeader("authorization")) {
      headers["Authorization"] = `Bearer ${auth.bearerToken}`;
    }
  } else if (auth.type === "basic" && (auth.basicUser || auth.basicPass)) {
    if (!hasHeader("authorization")) {
      const token = Buffer.from(`${auth.basicUser || ""}:${auth.basicPass || ""}`).toString("base64");
      headers["Authorization"] = `Basic ${token}`;
    }
  } else if (auth.type === "apikey" && auth.apiKeyName && auth.apiKeyValue) {
    if (auth.apiKeyIn === "query") {
      parsedUrl.searchParams.set(auth.apiKeyName, auth.apiKeyValue);
    } else if (!hasHeader(auth.apiKeyName)) {
      headers[auth.apiKeyName] = auth.apiKeyValue;
    }
  }

  // Build body
  const method = String(req.method || "GET").toUpperCase();
  const bodyAllowed = method !== "GET" && method !== "HEAD";
  let body = undefined;

  if (bodyAllowed) {
    if (req.bodyType === "json") {
      const text = (req.bodyText || "").trim();
      if (text) {
        try {
          JSON.parse(text);
        } catch (err) {
          throw new Error(`Invalid JSON body: ${err.message}`);
        }
        body = text;
        if (!hasHeader("content-type")) {
          headers["Content-Type"] = "application/json";
        }
      }
    } else if (req.bodyType === "raw") {
      if (req.bodyText) {
        body = req.bodyText;
        if (!hasHeader("content-type") && req.rawContentType) {
          headers["Content-Type"] = req.rawContentType;
        }
      }
    } else if (req.bodyType === "form") {
      const params = new URLSearchParams();
      for (const row of req.formParams || []) {
        const k = (row.key || "").trim();
        if (row.enabled !== false && k) {
          params.append(k, row.value ?? "");
        }
      }
      const encoded = params.toString();
      if (encoded) {
        body = encoded;
        if (!hasHeader("content-type")) {
          headers["Content-Type"] = "application/x-www-form-urlencoded";
        }
      }
    }
  }

  return {
    url: parsedUrl.toString(),
    method,
    headers,
    body,
  };
}

function parseTimeoutMs(val) {
  if (typeof val === "number") {
    if (!Number.isFinite(val) || val <= 0) {
      throw new Error(`Invalid timeout: "${val}". Examples: "10s", "500ms", "1m"`);
    }
    return val * 1000;
  }
  const trimmed = String(val || "10s").trim().toLowerCase();
  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*(ms|s|m|h)?$/);
  if (!match) {
    throw new Error(`Invalid timeout format: "${val}". Examples: "10s", "500ms", "1m"`);
  }
  const n = parseFloat(match[1]);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`Timeout must be greater than 0: "${val}"`);
  }
  const unit = match[2] || "s";
  if (unit === "ms") return n;
  if (unit === "m") return n * 60000;
  if (unit === "h") return n * 3600000;
  return n * 1000;
}

class SidebarProvider {
  constructor(context) {
    this.context = context;
    this._onDidChangeTreeData = new vscode.EventEmitter();
    this.onDidChangeTreeData = this._onDidChangeTreeData.event;
  }

  refresh() {
    this._onDidChangeTreeData.fire();
  }

  getSaved() {
    return this.context.globalState.get(SAVED_KEY, []);
  }

  getHistory() {
    return this.context.globalState.get(HISTORY_KEY, []);
  }

  getTreeItem(element) {
    return element;
  }

  getChildren(element) {
    if (!element) {
      const savedCount = this.getSaved().length;
      const historyCount = this.getHistory().length;

      const savedGroup = new vscode.TreeItem(
        `Saved Requests (${savedCount})`,
        vscode.TreeItemCollapsibleState.Expanded
      );
      savedGroup.id = "group:saved";
      savedGroup.contextValue = "group";
      savedGroup.iconPath = new vscode.ThemeIcon("bookmark");

      const historyGroup = new vscode.TreeItem(
        `History (${historyCount})`,
        vscode.TreeItemCollapsibleState.Expanded
      );
      historyGroup.id = "group:history";
      historyGroup.contextValue = "group";
      historyGroup.iconPath = new vscode.ThemeIcon("history");

      return [savedGroup, historyGroup];
    }

    if (element.id === "group:saved") {
      const saved = this.getSaved();
      if (saved.length === 0) {
        const empty = new vscode.TreeItem("No saved requests yet", vscode.TreeItemCollapsibleState.None);
        empty.iconPath = new vscode.ThemeIcon("info");
        return [empty];
      }
      return saved.map((req) => {
        const item = new vscode.TreeItem(
          `${req.method}  ${req.name || req.url}`,
          vscode.TreeItemCollapsibleState.None
        );
        item.id = `saved:${req.id}`;
        item.tooltip = `${req.method} ${req.url}`;
        item.description = req.name ? shortenUrl(req.url) : "";
        item.contextValue = "savedRequest";
        item.savedId = req.id;
        item.iconPath = new vscode.ThemeIcon(methodIcon(req.method));
        item.command = {
          command: "loadscope.openRequest",
          title: "Open Request",
          arguments: [req],
        };
        return item;
      });
    }

    if (element.id === "group:history") {
      const history = this.getHistory();
      if (history.length === 0) {
        const empty = new vscode.TreeItem("No runs yet", vscode.TreeItemCollapsibleState.None);
        empty.iconPath = new vscode.ThemeIcon("info");
        return [empty];
      }
      return history.map((entry) => {
        const tag = entry.runKind === "load" ? "LOAD" : entry.runKind === "break" ? "BREAK" : entry.statusCode || "REQ";
        const item = new vscode.TreeItem(
          `${entry.request.method}  ${shortenUrl(entry.request.url)}`,
          vscode.TreeItemCollapsibleState.None
        );
        item.id = `hist:${entry.id}`;
        item.description = `${tag} · ${formatRelativeTime(entry.timestamp)}`;
        item.tooltip = `${entry.request.method} ${entry.request.url}\n${entry.summaryText || ""}`;
        item.contextValue = "historyItem";
        item.iconPath = new vscode.ThemeIcon(
          entry.runKind === "load" ? "pulse" : entry.runKind === "break" ? "flame" : "globe"
        );
        item.command = {
          command: "loadscope.openRequest",
          title: "Open Request",
          arguments: [entry.request],
        };
        return item;
      });
    }

    return [];
  }
}

function methodIcon(method) {
  switch (String(method).toUpperCase()) {
    case "POST":
      return "cloud-upload";
    case "PUT":
    case "PATCH":
      return "edit";
    case "DELETE":
      return "trash";
    default:
      return "arrow-down";
  }
}

function shortenUrl(raw) {
  try {
    const u = new URL(raw);
    return u.host + u.pathname;
  } catch {
    return String(raw || "").slice(0, 40);
  }
}

function formatRelativeTime(ts) {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function buildWebviewHtml(webview, extensionUri, initialRequest) {
  const nonce = getNonce();
  const cssUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", "styles.css"));
  const jsUri = webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, "media", "webview.js"));
  const initialJson = JSON.stringify(initialRequest).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy"
        content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}'; img-src ${webview.cspSource} data:;" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>LoadScope Request</title>
  <link rel="stylesheet" href="${cssUri}" />
</head>
<body>
  <div id="app"></div>
  <script nonce="${nonce}">window.__INITIAL_REQUEST__ = ${initialJson};</script>
  <script nonce="${nonce}" src="${jsUri}"></script>
</body>
</html>`;
}

function openRequestPanel(context, sidebar, initialRequest) {
  const reqData = initialRequest
    ? JSON.parse(JSON.stringify(initialRequest))
    : createDefaultRequest();

  const panelTitle = reqData.name && reqData.name !== "New Request"
    ? `${reqData.method} ${reqData.name}`
    : "LoadScope Request";

  const panel = vscode.window.createWebviewPanel(
    "loadscope.request",
    panelTitle,
    vscode.ViewColumn.One,
    {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, "media")],
    }
  );

  panel.webview.html = buildWebviewHtml(panel.webview, context.extensionUri, reqData);

  let isRunning = false;
  let lastSummary = null;
  let lastBreakpoint = null;

  async function recordHistory(entry) {
    const history = context.globalState.get(HISTORY_KEY, []);
    const next = [
      {
        id: generateId(),
        timestamp: Date.now(),
        runKind: entry.runKind,
        statusCode: entry.statusCode,
        summaryText: entry.summaryText,
        request: entry.request,
      },
      ...history,
    ].slice(0, MAX_HISTORY);
    await context.globalState.update(HISTORY_KEY, next);
    sidebar.refresh();
  }

  panel.webview.onDidReceiveMessage(
    async (msg) => {
      if (!msg || typeof msg !== "object") return;

      if (msg.type === "saveRequest") {
        const req = msg.request || {};
        if (!req.id) req.id = generateId();
        const saved = context.globalState.get(SAVED_KEY, []);
        const idx = saved.findIndex((item) => item.id === req.id);
        const next = [...saved];
        if (idx >= 0) {
          next[idx] = req;
        } else {
          next.unshift(req);
        }
        await context.globalState.update(SAVED_KEY, next);
        sidebar.refresh();
        panel.title = `${req.method || "GET"} ${req.name || shortenUrl(req.url)}`;
        panel.webview.postMessage({ type: "toast", level: "info", text: "Request saved to sidebar." });
        return;
      }

      if (msg.type === "sendSingle") {
        if (isRunning) {
          panel.webview.postMessage({ type: "toast", level: "warn", text: "A request or test is already running." });
          return;
        }
        isRunning = true;
        panel.webview.postMessage({ type: "status", busy: true, label: "Sending request..." });
        try {
          const built = buildRequestConfig(msg.request);
          const timeoutMs = parseTimeoutMs(msg.request?.load?.timeout || "10s");
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), timeoutMs);

          const startMs = performance.now();
          let resp;
          try {
            resp = await fetch(built.url, {
              method: built.method,
              headers: built.headers,
              body: built.body,
              signal: controller.signal,
            });
          } finally {
            clearTimeout(timer);
          }

          const rawText = await resp.text();
          const elapsedMs = performance.now() - startMs;
          const headers = [];
          resp.headers.forEach((value, key) => headers.push({ key, value }));
          const contentType = resp.headers.get("content-type") || "";
          const sizeBytes = Buffer.byteLength(rawText, "utf8");

          const result = {
            status: resp.status,
            statusText: resp.statusText,
            ok: resp.ok,
            elapsedMs,
            sizeBytes,
            contentType,
            headers,
            body: rawText,
          };

          panel.title = `${built.method} ${msg.request.name && msg.request.name !== "New Request" ? msg.request.name : shortenUrl(built.url)}`;
          panel.webview.postMessage({ type: "singleResult", result });
          await recordHistory({
            runKind: "single",
            statusCode: resp.status,
            summaryText: `${resp.status} ${resp.statusText} (${elapsedMs.toFixed(0)} ms)`,
            request: msg.request,
          });
        } catch (err) {
          const message = err && err.name === "AbortError" ? "Request timed out." : String(err?.message || err);
          panel.webview.postMessage({ type: "runError", kind: "single", error: message });
        } finally {
          isRunning = false;
          panel.webview.postMessage({ type: "status", busy: false, label: "" });
        }
        return;
      }

      if (msg.type === "runLoad") {
        if (isRunning) {
          panel.webview.postMessage({ type: "toast", level: "warn", text: "A test is already running." });
          return;
        }
        isRunning = true;
        lastSummary = null;
        panel.webview.postMessage({
          type: "status",
          busy: true,
          label: "Running LoadScope load test...",
        });

        try {
          const loadscope = await getLoadScope(context.extensionPath);
          const built = buildRequestConfig(msg.request);
          const load = msg.request.load || {};

          const options = {
            url: built.url,
            method: built.method,
            headers: built.headers,
            body: built.body,
            duration: String(load.duration || "10s"),
            timeout: String(load.timeout || "10s"),
            warmup: load.warmup && load.warmup !== "0s" ? String(load.warmup) : undefined,
            mode: load.mode === "open" ? "open" : "closed",
            concurrency: Number(load.concurrency) || 10,
            rate: load.mode === "open" ? Number(load.rate) || 100 : undefined,
            distribution: load.distribution === "poisson" ? "poisson" : "uniform",
            honest: Boolean(load.honest),
            ttfb: Boolean(load.ttfb),
            workers: load.workers === "auto" ? "auto" : Number(load.workers) || 1,
            dashboard: false,
          };

          const summary = await loadscope.run(options);
          lastSummary = summary;
          panel.webview.postMessage({ type: "loadResult", summary });
          await recordHistory({
            runKind: "load",
            summaryText: `${summary.rps.toFixed(1)} req/s · p95 ${summary.p95.toFixed(1)}ms · err ${(summary.errorRate * 100).toFixed(2)}%`,
            request: msg.request,
          });
        } catch (err) {
          panel.webview.postMessage({
            type: "runError",
            kind: "load",
            error: String(err?.message || err),
          });
        } finally {
          isRunning = false;
          panel.webview.postMessage({ type: "status", busy: false, label: "" });
        }
        return;
      }

      if (msg.type === "runBreakpoint") {
        if (isRunning) {
          panel.webview.postMessage({ type: "toast", level: "warn", text: "A test is already running." });
          return;
        }
        isRunning = true;
        lastBreakpoint = null;
        panel.webview.postMessage({ type: "bpReset" });
        panel.webview.postMessage({
          type: "status",
          busy: true,
          label: "Finding breaking point...",
        });

        try {
          const loadscope = await getLoadScope(context.extensionPath);
          const built = buildRequestConfig(msg.request);
          const load = msg.request.load || {};
          const bp = msg.request.bp || {};

          const mode = bp.mode === "rate" ? "rate" : "concurrency";
          const start = Number(bp.start) || 10;
          const max = Number(bp.max) || 100;
          const step = Number(bp.step) || 10;
          if (start > max) {
            throw new Error(`Breaking point "Start" (${start}) cannot be greater than "Max" (${max}).`);
          }
          if (step <= 0) {
            throw new Error(`Breaking point "Step" (${step}) must be greater than 0.`);
          }
          const rawMaxP99 = bp.maxP99 !== "" && bp.maxP99 !== undefined ? Number(bp.maxP99) : undefined;
          const maxP99 = rawMaxP99 !== undefined && Number.isFinite(rawMaxP99) && rawMaxP99 > 0 ? rawMaxP99 : undefined;
          const maxErrorPct = Number(bp.maxErrorPct);
          const bpSummary = await loadscope.runBreakingPoint({
            url: built.url,
            method: built.method,
            headers: built.headers,
            body: built.body,
            mode,
            start,
            max,
            step,
            stepDuration: String(bp.stepDuration || "5s"),
            maxP95: bp.maxP95 !== "" && bp.maxP95 !== undefined && Number(bp.maxP95) > 0 ? Number(bp.maxP95) : 300,
            maxP99,
            maxErrorRate: Number.isFinite(maxErrorPct) && maxErrorPct >= 0 ? maxErrorPct / 100 : 0.01,
            refine: bp.refine !== false,
            tolerance: Number(bp.tolerance) > 0 ? Number(bp.tolerance) : 2,
            workers: load.workers === "auto" ? "auto" : Number(load.workers) || 1,
            honest: Boolean(load.honest),
            distribution: load.distribution === "poisson" ? "poisson" : "uniform",
            timeout: String(load.timeout || "10s"),
            onStepStart: (stepNumber, loadVal, isRefinement) => {
              panel.webview.postMessage({
                type: "status",
                busy: true,
                label: `${isRefinement ? "Refining" : "Testing"} step ${stepNumber}: load ${loadVal}...`,
              });
            },
            onStepComplete: (stepResult) => {
              panel.webview.postMessage({ type: "bpStep", step: stepResult });
            },
          });

          lastBreakpoint = bpSummary;
          panel.webview.postMessage({ type: "bpResult", summary: bpSummary });
          await recordHistory({
            runKind: "break",
            summaryText: bpSummary.breached
              ? `Safe capacity: ${bpSummary.safeCapacity ?? "none"} (${bpSummary.breachReason || "breach"})`
              : `No breach up to ${bpSummary.max}`,
            request: msg.request,
          });
        } catch (err) {
          panel.webview.postMessage({
            type: "runError",
            kind: "break",
            error: String(err?.message || err),
          });
        } finally {
          isRunning = false;
          panel.webview.postMessage({ type: "status", busy: false, label: "" });
        }
        return;
      }

      if (msg.type === "openHtmlReport") {
        if (!lastSummary) {
          panel.webview.postMessage({ type: "toast", level: "warn", text: "Run a load test first to view the HTML report." });
          return;
        }
        try {
          const loadscope = await getLoadScope(context.extensionPath);
          const html = loadscope.renderHtmlReport(lastSummary);
          const reportPanel = vscode.window.createWebviewPanel(
            "loadscope.htmlReport",
            `LoadScope Report — ${shortenUrl(lastSummary.target)}`,
            vscode.ViewColumn.Beside,
            { enableScripts: true }
          );
          reportPanel.webview.html = html;
        } catch (err) {
          vscode.window.showErrorMessage(`Failed to open HTML report: ${err.message}`);
        }
        return;
      }

      if (msg.type === "exportPdf") {
        if (!lastSummary) {
          panel.webview.postMessage({ type: "toast", level: "warn", text: "Run a load test first to export a PDF." });
          return;
        }
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file("loadscope-report.pdf"),
          filters: { "PDF Report": ["pdf"] },
        });
        if (!uri) return;
        try {
          const loadscope = await getLoadScope(context.extensionPath);
          await loadscope.generatePdfReport(lastSummary, uri.fsPath);
          vscode.window.showInformationMessage(`Saved PDF report to ${uri.fsPath}`);
        } catch (err) {
          vscode.window.showErrorMessage(`Failed to export PDF: ${err.message}`);
        }
        return;
      }

      if (msg.type === "exportJson") {
        const payload = msg.source === "break" ? lastBreakpoint : lastSummary;
        if (!payload) {
          panel.webview.postMessage({ type: "toast", level: "warn", text: "Run a test first to export JSON." });
          return;
        }
        const defaultName = msg.source === "break" ? "loadscope-breakpoint.json" : "loadscope-report.json";
        const uri = await vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(defaultName),
          filters: { JSON: ["json"] },
        });
        if (!uri) return;
        try {
          await fs.promises.writeFile(uri.fsPath, JSON.stringify(payload, null, 2), "utf8");
          vscode.window.showInformationMessage(`Saved JSON to ${uri.fsPath}`);
        } catch (err) {
          vscode.window.showErrorMessage(`Failed to export JSON: ${err.message}`);
        }
      }
    },
    undefined,
    context.subscriptions
  );
}

function activate(context) {
  const sidebar = new SidebarProvider(context);
  vscode.window.registerTreeDataProvider("loadscope.sidebar", sidebar);

  context.subscriptions.push(
    vscode.commands.registerCommand("loadscope.newRequest", () => {
      openRequestPanel(context, sidebar);
    }),
    vscode.commands.registerCommand("loadscope.openRequest", (req) => {
      openRequestPanel(context, sidebar, req);
    }),
    vscode.commands.registerCommand("loadscope.deleteSaved", async (item) => {
      if (!item || !item.savedId) return;
      const saved = context.globalState.get(SAVED_KEY, []);
      const next = saved.filter((r) => r.id !== item.savedId);
      await context.globalState.update(SAVED_KEY, next);
      sidebar.refresh();
    }),
    vscode.commands.registerCommand("loadscope.clearHistory", async () => {
      await context.globalState.update(HISTORY_KEY, []);
      sidebar.refresh();
    })
  );
}

function deactivate() {
  cachedLoadScope = null;
}

module.exports = {
  activate,
  deactivate,
  _internal: { buildRequestConfig, parseTimeoutMs, createDefaultRequest, shortenUrl, getLoadScope },
};
