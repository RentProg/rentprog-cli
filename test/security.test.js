// test/security.test.js — findings of the Daybreak review (2026-12-15), written in the fixed form:
// each test fails on 1.0.0 and holds the fix.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Readable } from "node:stream";
import { startFakeServer } from "../testkit/fake-server.js";
import { harness } from "../testkit/harness.js";
import { connect } from "../src/client.js";
import { render } from "../src/output.js";
import { helpText } from "../src/help.js";
import { main } from "../src/cli.js";

const R = (name, description = `${name}.`) => ({ name, description, inputSchema: { type: "object", properties: {} }, annotations: { readOnlyHint: true } });
const KEY = "rpa_test0001";
const ESC = "\u001b";

// ---- 1. Key in the process arguments (CWE-214) ----

test("SEC-1: ключ позиционным аргументом — предупреждение и подсказка про --key-stdin", async (t) => {
  const srv = await startFakeServer({ tools: [R("whoami")], handler: async () => ({ structuredContent: { user: { name: "Ivan" } } }) }); t.after(srv.close);
  const h = harness();
  assert.equal(await main(["login", KEY, "--url", srv.url], h.io), 0);
  assert.match(h.stderr(), /warning: a key in the command line/);
  assert.match(h.stderr(), /--key-stdin/);
});

test("SEC-1: ключ через --key-stdin — без предупреждения", async (t) => {
  const srv = await startFakeServer({ tools: [R("whoami")], handler: async () => ({ structuredContent: { user: { name: "Ivan" } } }) }); t.after(srv.close);
  const h = harness({}, { stdin: Object.assign(Readable.from([`${KEY}\n`]), { isTTY: false }) });
  assert.equal(await main(["login", "--key-stdin", "--url", srv.url], h.io), 0);
  assert.doesNotMatch(h.stderr(), /warning/);
});

// ---- 2. Loopback through the environment proxy (CWE-319) ----

async function countingProxy(t) {
  const state = { proxied: 0 };
  const proxy = http.createServer((req, res) => { state.proxied++; res.writeHead(502); res.end(); });
  proxy.on("connect", (req, sock) => { state.proxied++; sock.destroy(); });
  await new Promise((r) => proxy.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => { proxy.closeAllConnections(); proxy.close(() => r()); }));
  state.url = `http://127.0.0.1:${proxy.address().port}`;
  return state;
}

for (const host of ["localhost", "127.0.0.1"]) {
  test(`SEC-2: ${host} с ключом идёт мимо HTTP_PROXY даже при пустом NO_PROXY`, async (t) => {
    const target = await startFakeServer({ tools: [R("whoami")], handler: async () => ({ content: [] }) }); t.after(target.close);
    const proxy = await countingProxy(t);
    const c = await connect({ url: target.url.replace("127.0.0.1", host), key: target.key, timeoutMs: 5000, env: { HTTP_PROXY: proxy.url, HTTPS_PROXY: proxy.url, NO_PROXY: "" } });
    t.after(() => c.close());
    assert.equal((await c.listTools())[0].name, "whoami");
    assert.equal(proxy.proxied, 0);
  });
}

test("SEC-2: [::1] с ключом идёт мимо HTTP_PROXY", async (t) => {
  const target = await startFakeServer({ tools: [R("whoami")], handler: async () => ({ content: [] }), host: "::1" }); t.after(target.close);
  const url = `http://[::1]:${target.url.match(/:(\d+)\/mcp$/)[1]}/mcp`;
  const proxy = await countingProxy(t);
  const c = await connect({ url, key: target.key, timeoutMs: 5000, env: { HTTP_PROXY: proxy.url, NO_PROXY: "" } });
  t.after(() => c.close());
  assert.equal((await c.listTools())[0].name, "whoami");
  assert.equal(proxy.proxied, 0);
});

// ---- 3. Formulas in CSV (CWE-1236) ----

test("SEC-3: csv — строки-формулы выходят текстом (апостроф), в значениях и в заголовках", () => {
  const out = render({ items: [{ name: '=HYPERLINK("http://x","click")', a: "@SUM(A1)", b: "+1+cmd|' /C calc'!A0", c: "-2+3", d: "\t=1", e: "\r=1", "=h": 1 }] }, "csv");
  const [head, row] = out.split("\n");
  assert.equal(head, "name,a,b,c,d,e,'=h");
  assert.match(row, /^"'=HYPERLINK\(""http:\/\/x"",""click""\)"/);
  assert.match(row, /,'@SUM\(A1\),/);
  assert.match(row, /,'\+1\+cmd\|' \/C calc'!A0,/);
  assert.match(row, /,'-2\+3,/);
  assert.match(row, /,'\t=1,/);
  assert.match(row, /,"'\r=1",1$/);
});

test("SEC-3: csv — телефоны, отрицательные числа и обычный текст не меняются", () => {
  assert.equal(render({ items: [{ phone: "+7 900 123-45-67", sum: "-15.5", n: -5, name: "Anna" }] }, "csv"), "phone,sum,n,name\n+7 900 123-45-67,-15.5,-5,Anna\n");
  assert.equal(render({ "=k": "=v" }, "csv"), "key,value\n'=k,'=v\n");
});

// ---- 4. Terminal control characters (CWE-150) ----

test("SEC-4: table — управляющие символы видны как текст, в ячейках, заголовках и в режиме key: value", () => {
  const out = render({ items: [{ [`h${ESC}[31m`]: `hi${ESC}]0;pwned\u0007${ESC}[2Jbye\nnext`, c1: "x\u009by" }] }, "table");
  assert.ok(!/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/.test(out), JSON.stringify(out));
  assert.match(out, /h\\x1b\[31m/);
  assert.match(out, /hi\\x1b\]0;pwned\\x07\\x1b\[2Jbye\\nnext/);
  assert.match(out, /x\\x9by/);
  assert.equal(out.split("\n").length, 3);   // header, one row, trailing newline: the cell's \n did not split the row
  assert.doesNotMatch(render({ [`k${ESC}`]: `v${ESC}[2J` }, "table"), new RegExp(ESC));
});

test("SEC-4: справка инструмента не пропускает управляющие символы описания", () => {
  const out = helpText({ ...R("t", `Desc${ESC}[2J`), inputSchema: { type: "object", properties: { q: { type: "string", description: `arg${ESC}[31m` } } } });
  assert.doesNotMatch(out, new RegExp(ESC));
});

test("SEC-4: ошибка инструмента и имя владельца в терминале — без управляющих символов", async (t) => {
  const srv = await startFakeServer({
    tools: [R("whoami"), R("list_cars")],
    handler: async (name) => (name === "whoami"
      ? { structuredContent: { user: { name: `Ivan${ESC}]0;x\u0007` } } }
      : { isError: true, structuredContent: { error: "validation", message: `bad${ESC}[2J` } }),
  }); t.after(srv.close);
  const tty = (h) => { h.io.stdin = { isTTY: true }; h.io.stdout.isTTY = true; return h; };
  const h1 = tty(harness({ RENTPROG_API_KEY: KEY, RENTPROG_MCP_URL: srv.url }));
  assert.equal(await main(["list_cars"], h1.io), 3);
  assert.match(h1.stderr(), /bad\\x1b\[2J/);
  assert.doesNotMatch(h1.stderr(), new RegExp(ESC));
  const h2 = harness();
  assert.equal(await main(["login", "--url", srv.url, "--key-stdin"], { ...h2.io, stdin: Object.assign(Readable.from([KEY]), { isTTY: false }) }), 0);
  assert.doesNotMatch(h2.stderr(), new RegExp(ESC));
});

test("SEC-4: подсказка об ожидающей операции — без управляющих символов (оба вхождения operation_id)", async (t) => {
  const PAY = { name: "pay_fine", description: "Pay.", inputSchema: { type: "object", required: ["fine_id", "idempotency_key"], properties: { fine_id: { type: "integer" }, idempotency_key: { type: "string" } } }, annotations: { readOnlyHint: false } };
  const srv = await startFakeServer({ tools: [PAY], handler: async () => ({ structuredContent: { status: "pending_approval", operation_id: `9${ESC}]0;x\u0007` } }) }); t.after(srv.close);
  const h = harness({ RENTPROG_API_KEY: KEY, RENTPROG_MCP_URL: srv.url });
  assert.equal(await main(["pay_fine", "--fine-id", "1"], h.io), 10);
  assert.match(h.stderr(), /--operation-id 9\\x1b\]0;x\\x07 --wait/);
  assert.doesNotMatch(h.stderr(), new RegExp(`[${ESC}\u0007]`));
});

test("SEC-4: уровни при входе — без C1 (JSON.stringify экранирует только C0)", async (t) => {
  const srv = await startFakeServer({ tools: [R("whoami")], handler: async () => ({ structuredContent: { user: { name: "Ivan" }, levels: { crm: "read\u009b2J" } } }) }); t.after(srv.close);
  const h = harness({}, { stdin: Object.assign(Readable.from([KEY]), { isTTY: false }) });
  assert.equal(await main(["login", "--key-stdin", "--url", srv.url], h.io), 0);
  assert.doesNotMatch(h.stderr(), /\u009b/);
  assert.match(h.stderr(), /read\\x9b2J/);
});

test("SEC-4: --wait по истечении срока — подсказка с operation_id от сервера без управляющих символов", { timeout: 15_000 }, async (t) => {
  const PAY = { name: "pay_fine", description: "Pay.", inputSchema: { type: "object", required: ["fine_id", "idempotency_key"], properties: { fine_id: { type: "integer" }, idempotency_key: { type: "string" } } }, annotations: { readOnlyHint: false } };
  const OP = { name: "operation_status", description: "Op.", inputSchema: { type: "object", required: ["operation_id"], properties: { operation_id: { type: "string" } } }, annotations: { readOnlyHint: true } };
  const id = `9${ESC}[2J`;
  const srv = await startFakeServer({ tools: [PAY, OP], handler: async () => ({ structuredContent: { status: "pending_approval", operation_id: id } }) }); t.after(srv.close);
  const h = harness({ RENTPROG_API_KEY: KEY, RENTPROG_MCP_URL: srv.url, RENTPROG_WAIT_INTERVAL_MS: "20" });
  assert.equal(await main(["pay_fine", "--fine-id", "1", "--wait", "1"], h.io), 10);
  assert.match(h.stderr(), /still waiting; check later: .*--operation-id 9\\x1b\[2J --wait/);
  assert.doesNotMatch(h.stderr(), new RegExp(ESC));
});
