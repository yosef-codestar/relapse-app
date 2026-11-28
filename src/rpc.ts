import { readdir, readFile, writeFile, mkdir, rm, rename } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import type { ServerResponse } from "node:http";
import { Client, listClients } from "relapsesdk";

const root = join(import.meta.dirname, "..");
const sections: Record<string, string> = {
  scripts: join(root, "scripts"),
  autoexec: join(root, "autoexec"),
};

const streams = new Set<ServerResponse>();
const clients = new Map<string, Client>();

export function addStream(res: ServerResponse) {
  res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
  res.write(": ok\n\n");
  streams.add(res);
  res.on("close", () => streams.delete(res));
}

function emit(type: string, data: unknown) {
  const line = `data: ${JSON.stringify({ type, data })}\n\n`;
  for (const res of streams) res.write(line);
}

function log(level: string, text: string) {
  emit("console", { level, text });
}

function pathIn(section: unknown, path: unknown): string {
  const base = sections[String(section)];
  if (!base) throw new Error(`Unknown section: ${String(section)}`);
  const full = resolve(base, String(path ?? ""));
  if (full !== base && !full.startsWith(base + sep)) throw new Error("Path escapes its section.");
  return full;
}

interface TreeNode { path: string; name: string; kind: "file" | "folder"; children: TreeNode[] }

async function tree(base: string, rel = ""): Promise<TreeNode[]> {
  const entries = await readdir(join(base, rel), { withFileTypes: true }).catch(() => []);
  const nodes: TreeNode[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const path = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) nodes.push({ path, name: entry.name, kind: "folder", children: await tree(base, path) });
    else if (entry.isFile()) nodes.push({ path, name: entry.name, kind: "file", children: [] });
  }
  return nodes.sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === "folder" ? -1 : 1));
}

async function attach(socketPath: string) {
  const client = await Client.connect({ socketPath });
  clients.set(socketPath, client);
  const main = client.mainChannel;
  main.on("log", entry => log(entry.level, entry.text));
  main.on("close", info => {
    clients.delete(socketPath);
    log("warn", info.error?.message ?? "Client disconnected.");
    emit("clients-changed", [...clients.keys()]);
  });
  emit("client-authed", socketPath);
}

let syncing: Promise<void> | undefined;

/** Attaches to every discoverable client and publishes the list when it changes. */
async function sync() {
  const before = [...clients.keys()].join("\n");
  for (const info of await listClients()) {
    if (clients.has(info.socketPath)) continue;
    try {
      await attach(info.socketPath);
    } catch (error) {
      log("error", `Attach failed: ${String(error instanceof Error ? error.message : error)}`);
    }
  }
  if ([...clients.keys()].join("\n") !== before) emit("clients-changed", [...clients.keys()]);
}

function syncOnce() {
  syncing ??= sync().finally(() => { syncing = undefined; });
  return syncing;
}

setInterval(() => { if (streams.size) void syncOnce().catch(() => {}); }, 3000);

async function execute(target: unknown, source: string) {
  const targets = !target || target === "all" ? [...clients.values()] : [clients.get(String(target))].filter((c): c is Client => !!c);
  if (!targets.length) throw new Error("No client attached.");
  await Promise.all(targets.map(async c => {
    const main = c.mainChannel;
    if (!main.ready) {
      log("info", "Waiting for the executor to be ready. Join a game if you have not yet.");
      let timer: NodeJS.Timeout | undefined;
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Executor is not ready after 30 seconds. Join a game and try again.")), 30000);
      });
      try {
        await Promise.race([main.waitFor("status", status => status.ready), timeout]);
      } finally {
        clearTimeout(timer);
      }
    }
    await main.execute(source, { name: "ui.luau" });
  }));
}

type Args = Record<string, unknown>;

export async function handleRpc(cmd: string, a: Args): Promise<unknown> {
  switch (cmd) {
    case "clients": await syncOnce(); return [...clients.keys()];
    case "attach": {
      await syncOnce();
      const attached = [...clients.keys()];
      if (a.auto) return attached;
      emit("clients-changed", attached);
      if (!attached.length) throw new Error("No Roblox client found. Launch Sober and join a game first.");
      return attached;
    }
    case "execute": await execute(a.client, String(a.source ?? "")); return null;
    case "scripts_list": return tree(pathIn(a.section, ""));
    case "scripts_read": return readFile(pathIn(a.section, a.path), "utf8");
    case "scripts_write": await writeFile(pathIn(a.section, a.path), String(a.content ?? "")); return null;
    case "scripts_create_file": {
      const file = pathIn(a.section, a.path);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, String(a.contents ?? ""), { flag: "wx" });
      return null;
    }
    case "scripts_create_folder": await mkdir(pathIn(a.section, a.path), { recursive: true }); return null;
    case "scripts_delete": await rm(pathIn(a.section, a.path), { recursive: true }); return null;
    case "scripts_rename": await rename(pathIn(a.section, a.from), pathIn(a.section, a.to)); return null;
    case "scripts_move": {
      const to = pathIn(a.toSection, a.to);
      await mkdir(dirname(to), { recursive: true });
      await rename(pathIn(a.fromSection, a.from), to);
      return null;
    }
    case "scripts_reveal": return null;
    case "luau_diagnostics": return [];
    default: return null;
  }
}

export async function initRpc() {
  for (const dir of Object.values(sections)) await mkdir(dir, { recursive: true });
}
