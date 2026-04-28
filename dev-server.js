const fs = require("fs");
const http = require("http");
const path = require("path");
const { ensureStore, readJsonBody, routeStoreRequest, sendJson } = require("./lib/store");

const root = __dirname;
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || (process.env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1");
const isProduction = process.env.NODE_ENV === "production";
const clients = new Set();

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

const liveReloadClient = `
<script>
(() => {
  const events = new EventSource("/__live-reload");
  events.addEventListener("reload", () => location.reload());
})();
</script>`;

ensureStore();

const server = http.createServer((request, response) => {
  const url = new URL(request.url, `http://${host}:${port}`);

  if (url.pathname.startsWith("/api/")) {
    handleApi(request, response, url);
    return;
  }

  if (url.pathname === "/__live-reload") {
    response.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    });
    response.write("\n");
    clients.add(response);
    request.on("close", () => clients.delete(response));
    return;
  }

  const requestedPath = url.pathname === "/" ? "/index.html" : url.pathname;
  const filePath = path.normalize(path.join(root, decodeURIComponent(requestedPath)));

  if (!filePath.startsWith(root)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    const extension = path.extname(filePath);
    response.writeHead(200, { "Content-Type": mimeTypes[extension] || "application/octet-stream" });

    if (extension === ".html" && !isProduction) {
      response.end(content.toString("utf8").replace("</body>", `${liveReloadClient}</body>`));
      return;
    }

    response.end(content);
  });
});

server.listen(port, host, () => {
  console.log(`Live reload server: http://localhost:${port}`);
});

fs.watch(root, { recursive: false }, (_eventType, filename) => {
  if (!filename || filename.startsWith(".") || filename === "dev-server.js") return;
  if (!/\.(html|css|js|svg|png|jpe?g|webp)$/i.test(filename)) return;

  for (const client of clients) {
    client.write("event: reload\ndata: now\n\n");
  }
});

function handleApi(request, response, url) {
  if (request.method === "GET") {
    routeStoreRequest({ method: request.method, pathname: url.pathname, body: {} })
      .then((result) => sendJson(response, result.status, result.body))
      .catch((error) => sendJson(response, 400, { error: error.message || "Invalid request" }));
    return;
  }

  readJsonBody(request)
    .then((body) => routeStoreRequest({ method: request.method, pathname: url.pathname, body }))
    .then((result) => sendJson(response, result.status, result.body))
    .catch((error) => sendJson(response, 400, { error: error.message || "Invalid request" }));
}
