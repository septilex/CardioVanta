// node shot.mjs <query> <out.png>
const pw = await import("file:///C:/Users/praji/AppData/Local/Temp/claude/f5ef29a99c292726/799abc0a-3817-496d-94fc-5c95a319f986/scratchpad/vt/node_modules/playwright-core/index.mjs");
const { chromium } = pw.default ?? pw;
const [qs, out] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] });
const p = await b.newPage({ viewport: { width: 1700, height: 580 } });
p.on("console", (m) => console.log(m.text()));
p.on("pageerror", (e) => console.log("ERR", e.message));
await p.goto("http://127.0.0.1:3499/index.html?" + qs);
await p.waitForFunction(() => window.__done, null, { timeout: 300000 });
await p.screenshot({ path: out });
await b.close();
