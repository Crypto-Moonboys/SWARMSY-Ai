// Keep this registration so old bridges cannot fall through to another endpoint.
// The private desktop workspace and its stored history are independent.
function sparkyWebEndpoints(app) {
  app.post("/api/sparky-web/chat", (_request, response) => {
    response.set("Cache-Control", "no-store");
    return response.status(410).json({ error: "web_chat_retired" });
  });
}

module.exports = { sparkyWebEndpoints };
