import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const CARDS_DIR = path.join(ROOT, "profile", "cards");
const CONFIG_PATH = path.join(ROOT, "profile", "config.json");
const PORT = Number(process.env.PORT ?? 4173);

function renderColumn(mode, config) {
  const projects = config.projects.slice(0, 4);
  const links = config.links.slice(0, 4);
  const card = (name, alt, width = "100%") =>
    `<img src="/profile/cards/${name}-${mode}.svg" alt="${alt}" style="width:${width};display:block;height:auto;" />`;

  return `
    <div class="gh-readme gh-${mode}">
      <div class="gh-header-bar">
        <span><strong>${config.username}</strong> / README.md</span>
        <span class="mode-pill">${mode.toUpperCase()}</span>
      </div>
      <div class="gh-body">
        <div class="row-full">${card("header", "Header")}</div>
        <div class="row-full">${card("about", "About")}</div>
        <div class="row-full">${card("stack", "Stack")}</div>
        <div class="row-pair">
          ${card("stats", "Stats", "49%")}
          ${card("languages", "Languages", "49%")}
        </div>
        <div class="row-full">${card("streak", "Streak")}</div>
        <div class="row-full">${card("projects-header", "Projects")}</div>
        <div class="row-pair">
          <a href="${projects[0].url}" target="_blank" rel="noreferrer" style="width:49%">${card("project-0", projects[0].name)}</a>
          <a href="${projects[1].url}" target="_blank" rel="noreferrer" style="width:49%">${card("project-1", projects[1].name)}</a>
        </div>
        <div class="row-pair">
          <a href="${projects[2].url}" target="_blank" rel="noreferrer" style="width:49%">${card("project-2", projects[2].name)}</a>
          <a href="${projects[3].url}" target="_blank" rel="noreferrer" style="width:49%">${card("project-3", projects[3].name)}</a>
        </div>
        <div class="row-links">
          ${links
            .map(
              (l, i) =>
                `<a href="${l.url}" target="_blank" rel="noreferrer" style="width:23.5%">${card(`link-${i}`, l.label)}</a>`
            )
            .join("")}
        </div>
        <div class="row-full">${card("footer", "Footer")}</div>
      </div>
    </div>
  `;
}

function buildHtml() {
  const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${config.username} — GitHub Profile Cards Preview</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      background: #090b0f;
      color: #e6edf3;
    }
    .toolbar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 12px 24px;
      background: rgba(13, 17, 23, 0.92);
      backdrop-filter: blur(8px);
      border-bottom: 1px solid #30363d;
    }
    .toolbar h1 {
      margin: 0;
      font-size: 14px;
      font-weight: 600;
    }
    .controls {
      display: flex;
      gap: 8px;
    }
    .controls button {
      border: 1px solid #30363d;
      background: #161b22;
      color: #c9d1d9;
      padding: 6px 12px;
      border-radius: 6px;
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    .controls button.active {
      background: #2f5fd0;
      border-color: #3b71f0;
      color: #fff;
    }
    .stage {
      padding: 28px 20px 64px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 32px;
    }
    .gh-readme {
      width: 100%;
      max-width: 896px;
      border-radius: 10px;
      overflow: hidden;
      border: 1px solid #30363d;
    }
    .gh-dark {
      background: #0d1117;
      border-color: #30363d;
      color: #e6edf3;
    }
    .gh-light {
      background: #ffffff;
      border-color: #d0d7de;
      color: #1f2328;
    }
    .gh-header-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 20px;
      font-size: 12px;
      border-bottom: 1px solid inherit;
    }
    .gh-dark .gh-header-bar { border-bottom: 1px solid #21262d; }
    .gh-light .gh-header-bar { border-bottom: 1px solid #d8dee4; }
    .mode-pill {
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.05em;
    }
    .gh-dark .mode-pill { background: #132042; color: #8fb2ff; }
    .gh-light .mode-pill { background: #eff4ff; color: #1e3a8a; }
    .gh-body {
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .row-full { width: 100%; }
    .row-pair {
      display: flex;
      justify-content: space-between;
      align-items: stretch;
      gap: 2%;
    }
    .row-links {
      display: flex;
      justify-content: space-between;
      align-items: stretch;
      gap: 2%;
    }
    .row-pair a, .row-links a {
      display: block;
      text-decoration: none;
    }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <header class="toolbar">
    <h1>GitHub README Preview (896px GitHub width) — @${config.username}</h1>
    <div class="controls">
      <button id="btn-both" class="active" onclick="setMode('both')">Dark + Light</button>
      <button id="btn-dark" onclick="setMode('dark')">Dark only</button>
      <button id="btn-light" onclick="setMode('light')">Light only</button>
    </div>
  </header>
  <main class="stage">
    <section id="pane-dark" style="width:100%;display:flex;justify-content:center;">
      ${renderColumn("dark", config)}
    </section>
    <section id="pane-light" style="width:100%;display:flex;justify-content:center;">
      ${renderColumn("light", config)}
    </section>
  </main>
  <script>
    function setMode(mode) {
      document.getElementById('pane-dark').classList.toggle('hidden', mode === 'light');
      document.getElementById('pane-light').classList.toggle('hidden', mode === 'dark');
      for (const id of ['both', 'dark', 'light']) {
        document.getElementById('btn-' + id).classList.toggle('active', id === mode);
      }
      document.body.style.background = mode === 'light' ? '#f6f8fa' : '#090b0f';
    }
  </script>
</body>
</html>`;
}

const server = Bun.serve({
  port: PORT,
  fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/" || url.pathname === "/index.html") {
      return new Response(buildHtml(), {
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }
    if (url.pathname.startsWith("/profile/cards/")) {
      const fileName = path.basename(url.pathname);
      const filePath = path.join(CARDS_DIR, fileName);
      if (fs.existsSync(filePath)) {
        return new Response(Bun.file(filePath), {
          headers: { "Content-Type": "image/svg+xml; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
    }
    if (url.pathname === "/favicon.ico") {
      return new Response(null, { status: 204 });
    }
    return new Response("Not found", { status: 404 });
  },
});

console.log(`Preview running at http://localhost:${server.port}`);
