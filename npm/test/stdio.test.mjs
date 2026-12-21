// End-to-end stdio test: initialize + tools/list (read-only) against the live router.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const cli = process.argv[2] || fileURLToPath(new URL("../bin/cli.js", import.meta.url));
const extra = process.argv.slice(3);
const child = spawn(process.execPath, [cli, ...extra], { stdio: ["pipe", "pipe", "pipe"] });
let out = "", err = "";
child.stdout.on("data", (d) => (out += d));
child.stderr.on("data", (d) => (err += d));

const send = (m) => child.stdin.write(JSON.stringify(m) + "\n");
send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "x402-router-mcp-stdio-test", version: "0.1.0" } } });
send({ jsonrpc: "2.0", method: "notifications/initialized" });
send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
send({ jsonrpc: "2.0", id: 3, method: "ping" });
// give the bridge time to answer, then close stdin like a host shutting down
setTimeout(() => child.stdin.end(), 8000);

const code = await new Promise((res) => child.on("exit", res));
const lines = out.split("\n").filter(Boolean);
const msgs = lines.map((l) => JSON.parse(l));
const init = msgs.find((m) => m.id === 1);
const tools = msgs.find((m) => m.id === 2);
const ping = msgs.find((m) => m.id === 3);
console.log("exit code:", code);
console.log("stdout lines:", lines.length, "| stderr:", JSON.stringify(err));
console.log("initialize serverInfo:", JSON.stringify(init?.result?.serverInfo), "protocol:", init?.result?.protocolVersion);
console.log("tools:", tools?.result?.tools?.map((t) => t.name).join(", "));
console.log("ping:", JSON.stringify(ping));
const ok = code === 0 && init?.result?.serverInfo?.name === "x402-router" && tools?.result?.tools?.length > 0 && ping?.result && msgs.length === 3;
console.log(ok ? "PASS" : "FAIL");
process.exit(ok ? 0 : 1);
