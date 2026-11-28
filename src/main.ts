import { Client, RelapseError, listClients } from "relapsesdk";

const clients = await listClients();
if (!clients.length) {
  console.log("No Relapse clients found. Launch one, then run this again.");
  process.exit(0);
}

const socketPath = process.argv[2] ?? clients[0]!.socketPath;
const client = await Client.connect({ socketPath });
const main = client.mainChannel;

main.on("log", entry => console.log(`[${entry.level}] ${entry.text}`));
main.on("status", status => console.log("Executor:", status.ready ? "ready" : "waiting"));

try {
  if (!main.ready) await main.waitFor("status", status => status.ready);
  await main.execute(`print('hello from relapsesdk')`, { name: "hello.luau" });
  await new Promise(resolve => setTimeout(resolve, 1000));
} catch (error) {
  console.error(error instanceof RelapseError ? `${error.code}: ${error.message}` : error);
  process.exitCode = 1;
} finally {
  client.close();
}
