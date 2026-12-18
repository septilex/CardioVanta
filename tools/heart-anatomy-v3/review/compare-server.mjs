// Static server for the offline source comparison render (evaluation only).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1"));
const V3 = "C:/AntiGravity Projects/CardioVanta-heart-anatomy-v3";
const routes = {
  "/three/": "C:/AntiGravity Projects/CardioVanta-heart-realism-refinement/node_modules/three/",
  "/src/": V3 + "/assets-source/",
  "/models/": V3 + "/public/models/explorer/",
  "/": here + "/",
};
const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".json": "application/json" };
http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  const pre = Object.keys(routes).find((p) => u.startsWith(p));
  const f = routes[pre] + u.slice(pre.length);
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" });
    res.end(d);
  });
}).listen(Number(process.argv[2] || 3499), "127.0.0.1");
