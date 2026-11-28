#!/usr/bin/env node
// Discord Rich Presence wrapper for the Relapse launcher.
// Usage: node relapse-rpc.mjs [launcher args...]
// Config: presence/config.json or env RELAPSE_RPC_CLIENT_ID.
import net from "node:net";
import { spawn, spawnSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const here = dirname(fileURLToPath(import.meta.url));
const config = {
  clientId: "",
  launcher: "/home/yosefn/Downloads/Relapse Executor/relapse-launcher",
  // After the launcher exits, keep the presence while a process matching this exists.
  watch: "relapse-launcher.real",
  details: "Editing a script",
  state: "Relapse",
  largeImage: "logo",
  largeText: "Relapse",
};
const cfgPath = join(here, "config.json");
if (existsSync(cfgPath)) Object.assign(config, JSON.parse(readFileSync(cfgPath, "utf8")));
if (process.env.RELAPSE_RPC_CLIENT_ID) config.clientId = process.env.RELAPSE_RPC_CLIENT_ID;

const OP = { HANDSHAKE: 0, FRAME: 1, CLOSE: 2, PING: 3, PONG: 4 };

function socketCandidates() {
  const run = process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid()}`;
  const dirs = [run, join(run, "app/com.discordapp.Discord"), join(run, "snap.discord"), join(run, ".flatpak/dev.vencord.Vesktop/xdg-run"), join(run, "app/dev.vencord.Vesktop")];
  const out = [];
  for (const d of dirs) for (let i = 0; i < 10; i++) out.push(join(d, `discord-ipc-${i}`));
  return out;
}

function encode(op, data) {
  const body = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

function tryConnect(path) {
  return new Promise(resolve => {
    const sock = net.createConnection(path);
    sock.once("connect", () => resolve(sock));
    sock.once("error", () => resolve(null));
  });
}

class Presence {
  sock = null;
  ready = false;
  activity = null;
  stopped = false;
  buf = Buffer.alloc(0);

  constructor(clientId) { this.clientId = clientId; }

  async connect() {
    while (!this.stopped && !this.sock) {
      for (const p of socketCandidates()) {
        if (!existsSync(p)) continue;
        const sock = await tryConnect(p);
        if (sock) { this.attach(sock); return; }
      }
      await new Promise(r => setTimeout(r, 10000));
    }
  }

  attach(sock) {
    this.sock = sock;
    this.buf = Buffer.alloc(0);
    sock.on("data", chunk => this.onData(chunk));
    sock.on("error", () => {});
    sock.on("close", () => {
      this.sock = null;
      this.ready = false;
      if (!this.stopped) setTimeout(() => void this.connect(), 5000);
    });
    sock.write(encode(OP.HANDSHAKE, { v: 1, client_id: this.clientId }));
  }

  onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (this.buf.length >= 8) {
      const op = this.buf.readInt32LE(0);
      const len = this.buf.readInt32LE(4);
      if (this.buf.length < 8 + len) return;
      let msg = {};
      try { msg = JSON.parse(this.buf.subarray(8, 8 + len).toString()); } catch {}
      this.buf = this.buf.subarray(8 + len);
      if (op === OP.PING) this.sock?.write(encode(OP.PONG, msg));
      else if (op === OP.CLOSE) { console.error(`[presence] Discord closed the connection: ${msg.message ?? ""}`); this.sock?.destroy(); }
      else if (op === OP.FRAME) {
        if (msg.evt === "READY") { this.ready = true; this.push(); }
        else if (msg.evt === "ERROR") console.error(`[presence] ${msg.data?.message ?? "error"}`);
      }
    }
  }

  push() {
    if (!this.ready || !this.sock) return;
    this.sock.write(encode(OP.FRAME, { cmd: "SET_ACTIVITY", args: { pid: process.pid, activity: this.activity }, nonce: randomUUID() }));
  }

  set(activity) { this.activity = activity; this.push(); }

  async stop() {
    this.stopped = true;
    if (this.ready && this.sock) {
      this.activity = null;
      this.push();
      await new Promise(r => setTimeout(r, 300));
    }
    this.sock?.destroy();
  }
}

function running(pattern) {
  return spawnSync("pgrep", ["-f", pattern]).status === 0;
}

async function main() {
  if (!config.clientId) {
    console.error("[presence] No Discord application ID set. Put it in presence/config.json as {\"clientId\": \"...\"} or set RELAPSE_RPC_CLIENT_ID. Starting the launcher without presence.");
  }
  const rpc = config.clientId ? new Presence(config.clientId) : null;
  if (rpc) {
    void rpc.connect();
    rpc.set({
      details: config.details,
      state: config.state,
      timestamps: { start: Math.floor(Date.now() / 1000) },
      assets: { large_image: config.largeImage, large_text: config.largeText },
    });
  }

  const child = spawn(config.launcher, process.argv.slice(2), { stdio: "inherit", cwd: dirname(config.launcher) });
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));

  // Keep the presence for as long as the launcher is open, then clear it.
  let code = null;
  child.on("error", err => { console.error(`[presence] Could not start launcher: ${err.message}`); code = 1; });
  child.on("exit", c => { code = c ?? 0; });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pattern = config.watch || (config.launcher.split("/").pop() ?? "relapse-launcher.real");

  // Wait for the launched process to finish. It may also hand off to a background copy, so keep
  // going while any matching launcher process is still alive.
  while (code === null) await sleep(500);
  for (let i = 0; i < 6 && !running(pattern); i++) await sleep(500);
  while (running(pattern)) await sleep(2000);

  if (rpc) await rpc.stop();
  process.exit(code ?? 0);
}

await main();
