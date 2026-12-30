# LoadScope API & Load Tester

A Thunder Client-style API client and HTTP load testing UI for **LoadScope** — directly inside VS Code, with zero CLI commands required.

## Features

- **Request Builder**: Configure HTTP method (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`), URL, Query Params (auto-synced with the URL), Headers, Auth (`None`, `Bearer`, `Basic`, `API Key`), and Body (`None`, `JSON` with formatter, `Text / Raw`, `Form URL-Encoded`).
- **Send Single Request**: Instant response preview with status badge, latency, payload size, formatted JSON body, and response headers.
- **Run Load Test**: Executes the bundled LoadScope engine (`undici`, Worker Threads, Coordinated Omission correction, optional TTFB) in closed or open arrival mode (Uniform / Poisson), displaying KPIs, an SVG latency chart, status breakdown, and warnings.
- **Find Breaking Point**: Automated stepped ramp and binary search capacity detection with live `PASS` / `BREACH` updates against configurable p95, p99, and error-rate thresholds.
- **One-Click Reports**: Open an interactive HTML report inside VS Code, or export PDF and JSON reports.
- **Saved Requests & History**: Save requests and revisit your last 30 runs from the sidebar, persisted in VS Code global state.

## Getting Started

1. Install **LoadScope API & Load Tester** (`shaikafrid.loadscope-vscode`) from the VS Code Marketplace.
2. Click the **LoadScope** gauge icon in the Activity Bar.
3. Click **New Request** (`+`) to open the request builder.
4. Enter a target URL and configure headers, auth, or body as needed.
5. Choose an action:
   - **Send** for a single HTTP request and response preview.
   - **Run Load Test** to benchmark throughput, latency percentiles, and errors.
   - **Find Breaking Point** to discover maximum safe capacity.

No separate CLI or `npm` installation is required — the LoadScope engine is bundled inside the extension.

## Commands

| Command | Description |
| :--- | :--- |
| `LoadScope: New Request` | Open a new request builder tab |
| `LoadScope: Clear History` | Clear saved run history from the sidebar |

You can also click any saved request or history entry in the sidebar to reopen it, or use the inline trash icon to delete a saved request.

## Extension Settings

| Setting | Default | Description |
| :--- | :--- | :--- |
| `loadscope.distPath` | `""` | Optional path to LoadScope's compiled `dist/index.js` to override the bundled engine. |

## Requirements

- VS Code `1.85.0` or later.

## Links

- [GitHub Repository](https://github.com/shaikafridd/loadscope)
- [Report an Issue](https://github.com/shaikafridd/loadscope/issues)
- [MIT License](https://github.com/shaikafridd/loadscope/blob/main/LICENSE)

---

*Want to contribute or build the extension from source? See the [LoadScope repository](https://github.com/shaikafridd/loadscope).*
