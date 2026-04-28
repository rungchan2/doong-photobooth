const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const defaultAssetIds = new Set(["snow", "heart", "star", "spark"]);

function getDataDir() {
  if (process.env.DATA_DIR) return process.env.DATA_DIR;
  if (process.env.VERCEL) return "/tmp/doong-photobooth";
  return path.join(root, "data");
}

function getStorePath() {
  return path.join(getDataDir(), "store.json");
}

function emptyStore() {
  return {
    hiddenDefaultAssets: [],
    uploadedAssets: [],
    captures: [],
    assetScales: {},
  };
}

function ensureStore() {
  const dataDir = getDataDir();
  const storePath = getStorePath();
  fs.mkdirSync(dataDir, { recursive: true });

  if (!fs.existsSync(storePath)) {
    writeStore(emptyStore());
  }
}

function readStore() {
  ensureStore();

  try {
    const store = JSON.parse(fs.readFileSync(getStorePath(), "utf8"));
    return {
      hiddenDefaultAssets: Array.isArray(store.hiddenDefaultAssets) ? store.hiddenDefaultAssets : [],
      uploadedAssets: Array.isArray(store.uploadedAssets) ? store.uploadedAssets : [],
      captures: Array.isArray(store.captures) ? store.captures : [],
      assetScales: store.assetScales && typeof store.assetScales === "object" ? store.assetScales : {},
    };
  } catch {
    return emptyStore();
  }
}

function writeStore(store) {
  fs.mkdirSync(getDataDir(), { recursive: true });
  fs.writeFileSync(getStorePath(), `${JSON.stringify(store, null, 2)}\n`);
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

function normalizeRequestBody(body) {
  if (!body) return {};

  if (typeof body === "string") {
    try {
      return JSON.parse(body);
    } catch {
      throw new Error("Invalid JSON body");
    }
  }

  if (typeof body === "object") return body;
  return {};
}

async function routeStoreRequest({ method, pathname, body }) {
  if (method === "GET" && pathname === "/api/store") {
    return { status: 200, body: readStore() };
  }

  if (method === "POST" && pathname === "/api/assets") {
    const { asset } = normalizeRequestBody(body);
    const store = readStore();
    const normalizedAsset = stripAsset(asset);
    store.uploadedAssets = [
      ...store.uploadedAssets.filter((item) => item.id !== normalizedAsset.id),
      normalizedAsset,
    ];
    writeStore(store);
    return { status: 200, body: store };
  }

  if (method === "DELETE" && pathname.startsWith("/api/assets/")) {
    const assetId = decodeURIComponent(pathname.replace("/api/assets/", ""));
    const store = readStore();

    if (defaultAssetIds.has(assetId)) {
      store.hiddenDefaultAssets = [...new Set([...store.hiddenDefaultAssets, assetId])];
    }

    store.uploadedAssets = store.uploadedAssets.filter((asset) => asset.id !== assetId);
    writeStore(store);
    return { status: 200, body: store };
  }

  if (method === "POST" && pathname === "/api/asset-scale") {
    const { assetId, scale } = normalizeRequestBody(body);
    const store = readStore();
    store.assetScales[String(assetId)] = clampScale(Number(scale));
    writeStore(store);
    return { status: 200, body: store };
  }

  if (method === "POST" && pathname === "/api/captures") {
    const { capture } = normalizeRequestBody(body);
    const store = readStore();
    const normalizedCapture = stripCapture(capture);
    store.captures = [
      ...store.captures.filter((item) => item.id !== normalizedCapture.id),
      normalizedCapture,
    ];
    writeStore(store);
    return { status: 200, body: store };
  }

  if (method === "DELETE" && pathname.startsWith("/api/captures/")) {
    const captureId = decodeURIComponent(pathname.replace("/api/captures/", ""));
    const store = readStore();
    store.captures = store.captures.filter((capture) => capture.id !== captureId);
    writeStore(store);
    return { status: 200, body: store };
  }

  return { status: 404, body: { error: "Not found" } };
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
        resolve(normalizeRequestBody(body));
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

module.exports = {
  ensureStore,
  readJsonBody,
  routeStoreRequest,
  sendJson,
};
