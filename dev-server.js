const fs = require("fs");
const http = require("http");
const path = require("path");

const root = __dirname;
const dataDir = process.env.DATA_DIR || path.join(root, "data");
const storePath = path.join(dataDir, "store.json");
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
  if (request.method === "GET" && url.pathname === "/api/store") {
    sendJson(response, 200, readStore());
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/assets") {
    readJsonBody(request)
      .then(({ asset }) => {
        const store = readStore();
        const normalizedAsset = stripAsset(asset);
        store.uploadedAssets = [
          ...store.uploadedAssets.filter((item) => item.id !== normalizedAsset.id),
          normalizedAsset,
        ];
        writeStore(store);
        sendJson(response, 200, store);
      })
      .catch(() => sendJson(response, 400, { error: "Invalid asset payload" }));
    return;
  }

  if (request.method === "DELETE" && url.pathname.startsWith("/api/assets/")) {
    const assetId = decodeURIComponent(url.pathname.replace("/api/assets/", ""));
    const store = readStore();
    const defaultAssetIds = new Set(["snow", "heart", "star", "spark"]);
    if (defaultAssetIds.has(assetId)) {
      store.hiddenDefaultAssets = [...new Set([...store.hiddenDefaultAssets, assetId])];
    }
    store.uploadedAssets = store.uploadedAssets.filter((asset) => asset.id !== assetId);
    writeStore(store);
    sendJson(response, 200, store);
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/asset-scale") {
    readJsonBody(request)
      .then(({ assetId, scale }) => {
        const store = readStore();
        store.assetScales[String(assetId)] = clampScale(Number(scale));
        writeStore(store);
        sendJson(response, 200, store);
      })
      .catch(() => sendJson(response, 400, { error: "Invalid asset scale payload" }));
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/captures") {
    readJsonBody(request)
      .then(({ capture }) => {
        const store = readStore();
        const normalizedCapture = stripCapture(capture);
        store.captures = [
          ...store.captures.filter((item) => item.id !== normalizedCapture.id),
          normalizedCapture,
        ];
        writeStore(store);
        sendJson(response, 200, store);
      })
      .catch(() => sendJson(response, 400, { error: "Invalid capture payload" }));
    return;
  }

  if (request.method === "DELETE" && url.pathname.startsWith("/api/captures/")) {
    const captureId = decodeURIComponent(url.pathname.replace("/api/captures/", ""));
    const store = readStore();
    store.captures = store.captures.filter((capture) => capture.id !== captureId);
    writeStore(store);
    sendJson(response, 200, store);
    return;
  }

  sendJson(response, 404, { error: "Not found" });
}

function ensureStore() {
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(storePath)) {
    writeStore({
      hiddenDefaultAssets: [],
      uploadedAssets: [],
      captures: [],
      assetScales: {},
    });
  }
}

function readStore() {
  ensureStore();
  try {
    const store = JSON.parse(fs.readFileSync(storePath, "utf8"));
    return {
      hiddenDefaultAssets: Array.isArray(store.hiddenDefaultAssets) ? store.hiddenDefaultAssets : [],
      uploadedAssets: Array.isArray(store.uploadedAssets) ? store.uploadedAssets : [],
      captures: Array.isArray(store.captures) ? store.captures : [],
      assetScales: store.assetScales && typeof store.assetScales === "object" ? store.assetScales : {},
    };
  } catch {
    return {
      hiddenDefaultAssets: [],
      uploadedAssets: [],
      captures: [],
      assetScales: {},
    };
  }
}

function writeStore(store) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(storePath, `${JSON.stringify(store, null, 2)}\n`);
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 30 * 1024 * 1024) {
        reject(new Error("Payload too large"));
        request.destroy();
      }
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    request.on("error", reject);
  });
}

function sendJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

function stripAsset(asset = {}) {
  return {
    id: String(asset.id || `upload-${Date.now()}`),
    label: String(asset.label || "업로드"),
    src: String(asset.src || ""),
    builtIn: false,
  };
}

function stripCapture(capture = {}) {
  return {
    id: String(capture.id || `shot-${Date.now()}`),
    src: String(capture.src || ""),
    createdAt: String(capture.createdAt || new Date().toISOString()),
  };
}

function clampScale(scale) {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(3, Math.max(0.45, scale));
}
