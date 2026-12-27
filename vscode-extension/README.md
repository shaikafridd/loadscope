# LoadScope VS Code Extension

A Thunder Client-style API & load testing UI for **LoadScope** — zero CLI commands needed.

## Features

- **Request Builder Form**: Select HTTP method (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, `OPTIONS`), URL, Query Params (auto-synced with URL), Headers, Auth (`None`, `Bearer`, `Basic`, `API Key`), and Body (`None`, `JSON` with formatter, `Text / Raw`, `Form URL-Encoded`).
- **Send Single Request**: Instant Thunder Client-style response preview (status badge, latency, size, pretty JSON body, response headers).
- **Run Load Test**: Runs the real LoadScope engine (`undici`, Worker Threads, Coordinated Omission correction, TTFB) and displays KPIs, SVG latency chart, status breakdown, and warnings.
- **Find Breaking Point**: Stepped ramp + binary search capacity detection with live PASS/BREACH updates.
- **One-Click Reports**: Open interactive HTML report inside VS Code or export PDF / JSON files.
- **Sidebar**: Saved Requests and Run History persisted in VS Code global state.

## Running Locally (No `npm install` Needed)

1. Build LoadScope once from the repo root (already built if `dist/` exists):
   ```bash
   npm run build
   ```
2. Open the `vscode-extension/` folder in VS Code:
   ```bash
   code vscode-extension
   ```
3. Press **F5** to launch the Extension Development Host.
4. Click the **LoadScope** lightning-scope icon in the Activity Bar and click **New Request**.

## Using Outside This Repo

If you copy or package this extension separately, set `loadscope.distPath` in VS Code Settings to the path of `loadscope/dist/index.js` (or ensure `loadscope` is resolvable from Node).

## Packaging & Publishing to VS Code Marketplace

1. Confirm `"publisher"` in `package.json` matches your [VS Code Marketplace publisher ID](https://marketplace.visualstudio.com/manage).
2. Install runtime dependencies and bundle the engine:
   ```bash
   cd vscode-extension
   npm install --omit=dev
   npm run prepare-engine
   ```
3. Package and publish:
   ```bash
   npx @vscode/vsce package
   npx @vscode/vsce login <your-publisher-id>
   npx @vscode/vsce publish
   ```
