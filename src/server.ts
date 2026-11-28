import { createServer, type ServerResponse } from "node:http";
import { RelapseError } from "relapsesdk";
import { addStream, handleRpc, initRpc } from "./rpc.js";
import { serveStatic } from "./static.js";

const port = Number(process.env.PORT ?? 3000);

async function readBody(req: AsyncIterable<Buffer>) {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : {};
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body ?? null));
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  try {
    if (req.method === "GET" && url.pathname === "/events") {
      addStream(res);
      return;
    }
    if (req.method === "POST" && url.pathname.startsWith("/rpc/")) {
      const cmd = decodeURIComponent(url.pathname.slice(5));
      send(res, 200, await handleRpc(cmd, await readBody(req)));
      return;
    }
    if (req.method === "GET" && (await serveStatic(url.pathname, res))) return;
    send(res, 404, { error: "not found" });
  } catch (error) {
    const message = error instanceof RelapseError ? `${error.code}: ${error.message}` : String(error instanceof Error ? error.message : error);
    send(res, 500, { error: message });
  }
});

/** Starts the HTTP server on localhost. Pass 0 to let the OS pick a free port. Resolves with the bound port. */
export async function startServer(listenPort = 0): Promise<number> {
  await initRpc();
  return new Promise((resolvePort, reject) => {
    server.once("error", reject);
    server.listen(listenPort, "127.0.0.1", () => resolvePort((server.address() as import("node:net").AddressInfo).port));
  });
}

// Started directly (npm start): listen right away. Imported by the Electron main process: stay idle.
if (process.argv[1] === import.meta.filename) {
  const actual = await startServer(port);
  console.log(`Relapse UI: http://127.0.0.1:${actual}`);
}
