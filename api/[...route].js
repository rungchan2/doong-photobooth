const { ensureStore, routeStoreRequest } = require("../lib/store");

module.exports = async (request, response) => {
  ensureStore();

  try {
    const url = new URL(request.url, `https://${request.headers.host || "localhost"}`);
    const result = await routeStoreRequest({
      method: request.method,
      pathname: url.pathname,
      body: request.body,
    });

    response.status(result.status).json(result.body);
  } catch (error) {
    response.status(400).json({ error: error.message || "Invalid request" });
  }
};
