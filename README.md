# Potassium Ui for relapse 

a local web and desktop UI for the Relapse It runs a small http server on `127.0.0.1`, serves a prebuilt editor UI from `public/`, and talks to running Relapse clients through [`relapsesdk`](https://www.npmjs.com/package/relapsesdk). you can run it in a browser or wrap it in an electron window.

## How to run

you need Node.js 20 or newer and git installed. open a terminal and run these commands one by one:

```bash
git clone https://github.com/yosef-codestar/relapse-app.git
cd relapse-app
npm install
npm run build
npm start
```

then open `http://127.0.0.1:3000` in your browser. to use the desktop window instead of the browser, run `npm run app` in place of `npm start`. launch Sober and join a game before you press attach so the UI can find a client.

### native window with tauri (wayland)

the tauri build opens the ui in a native window and not in a browser tab. it runs on wayland through webkitgtk. you need rust and the webkit2gtk-4.1 package installed (on arch: `sudo pacman -S rust webkit2gtk-4.1`).

```bash
npm install
npm run tauri:build
./src-tauri/target/release/potassium-ui
```

for development use `npm run tauri:dev`. the app starts the node server for you on a free port, so you do not need to run `npm start`. run it from the project folder or set `POTASSIUM_ROOT` to the project path.

attach only finds a client that was started through the relapse launcher. if attach says no client was found, close any sober that was started on its own, start `relapse-launcher`, join a game and press attach again.

## Features

- script editor UI with a file tree for the `scripts/` and `autoexec/` folders (create, rename, move, delete)
- auto-discovers running Relapse clients and attaches to them (re-checked every 3 seconds)
- run the current script on one client or on all attached clients
- live console that streams client logs to the UI over Server-Sent Events
- optional Electron shell: single-instance, sandboxed, external links open in your default browser
- optional Discord Rich Presence launcher wrapper

## Requirements

- Node.js 20 or newer
- npm
- A running Relapse client. For Roblox, launch Sober and join a game first.

## Install

```bash
npm install
npm run build
```

## Usage

Run as a local web app:

```bash
npm start
```

This prints `Relapse UI: http://127.0.0.1:3000`. Open that address in your browser. Set `PORT` to use a different port:

```bash
PORT=4000 npm start
```

Run as a desktop app with Electron (picks a free port automatically):

```bash
npm run app
```

Other scripts:

| Script | What it does |
| --- | --- |
| `npm run build` | Compile `src/` to `dist/` with `tsc` |
| `npm run check` | Type-check without emitting files |
| `npm run dev` | Build, then start the server |
| `npm run tauri:dev` | Build, then run the native tauri window in dev mode |
| `npm run tauri:build` | Build, then compile the native tauri binary |

## Project layout

```
src/
  server.ts     HTTP server: /rpc/<command>, /events (SSE), static files
  rpc.ts        Command handlers: clients, attach, execute, script file operations
  static.ts     Static file server for public/
  electron.ts   Electron main process
  main.ts       Small CLI example that connects to a client and runs a script
src-tauri/      Native tauri window that starts the node server
public/         Prebuilt UI bundle (served as is)
scripts/        Your scripts (created on first run)
autoexec/       Scripts for autoexec (created on first run)
tools/
  patch-ui.py   Patches a fresh UI bundle to use this app's HTTP API
presence/       Discord Rich Presence wrapper
```

The server only listens on `127.0.0.1`, and file operations are restricted to the `scripts/` and `autoexec/` folders (path traversal is rejected).

## Discord Rich Presence

`presence/relapse-rpc.mjs` starts the Relapse launcher and shows a Discord status while it runs.

1. create an application at the [Discord Developer Portal](https://discord.com/developers/applications) and copy its application ID.
2. copy the template and fill it in:

   ```bash
   cp presence/config.example.json presence/config.json
   ```

3. set `clientId` to your application ID. You can also set it with the `RELAPSE_RPC_CLIENT_ID` environment variable.
4. set `launcher` in `config.json` to the path of your `relapse-launcher`. The built-in default is a path on the author's machine and will not exist on yours.
5. start it with `presence/relapse`.

`presence/config.json` is git-ignored so your own settings stay local.

## Updating the UI bundle

The UI in `public/` is a prebuilt bundle. After replacing it with a new build, run `python tools/patch-ui.py public/assets/<bundle>.js` to point it at this app's `/rpc` and `/events` endpoints. The script aborts if any patch site is not found exactly once, so a changed bundle fails loudly instead of being half-patched.

## Disclaimer
not affilated with perm and his stuff 
