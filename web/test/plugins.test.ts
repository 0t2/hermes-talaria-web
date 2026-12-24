import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { pluginNote, pluginRows, plugins, pluginSwitches, setPluginEnabled, setPluginSwitch, withPluginSwitch, type PluginRow, type PluginSwitch } from "../src/mgmt";
import { RpcError } from "../src/gateway";
import { t } from "../src/strings";

const realFetch = globalThis.fetch;
afterEach(() => void (globalThis.fetch = realFetch));

const field = (key: string, type: string, rest = {}) => ({ key, type, label: key.toUpperCase(), description: "What it does", ...rest });
const row = (key: string, ...settings_schema: ReturnType<typeof field>[]): PluginRow => ({ key, install_dir: `/plugins/${key}`, settings_schema });
const demo = { name: "demo-plugin", path: "/plugins/demo-plugin", runtime_status: "enabled" };

/** A gateway that answers every call with `answer`, or throws it. */
function gatewayWith(answer: unknown) {
  const calls: unknown[] = [];
  const call = async (method: string, params?: unknown): Promise<any> => {
    calls.push([method, params]);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { calls, call };
}

test("an enabled plugin shows its boolean settings and no other type", () => {
  const rows = [row("demo-plugin",
    field("alerts", "boolean", { value: true }),
    field("digest", "boolean", { default: true }),
    field("sounds", "boolean", { value: false, default: true }),
    field("quiet", "boolean"),
    ...["string", "number", "enum", "secret", "json"].map((type) => field(type, type, { value: true })))];
  assert.deepEqual(pluginSwitches(demo, rows).map((s) => [s.key, s.on]), [["alerts", true], ["digest", true], ["sounds", false], ["quiet", false]]);
  assert.deepEqual(pluginSwitches(demo, rows)[0], { plugin: "demo-plugin", key: "alerts", label: "ALERTS", description: "What it does", on: true });
  for (const runtime_status of ["disabled", "inactive"]) assert.deepEqual(pluginSwitches({ ...demo, runtime_status }, rows), []);
  assert.deepEqual(pluginSwitches(demo, [{ key: "demo-plugin", install_dir: demo.path }]), []);
});

test("installed plugins come before the bundled ones, each group in the order Hermes gives", async () => {
  const list = [["web-exa", "bundled"], ["basic", "bundled"], ["zeta", "user"], ["demo-plugin", "git"], ["gone", "user", true]]
    .map(([name, source, user_hidden]) => ({ name, source, user_hidden }));
  globalThis.fetch = (async () => Response.json({ plugins: list })) as typeof fetch;
  assert.deepEqual((await plugins()).map((p) => p.name), ["zeta", "demo-plugin", "web-exa", "basic"]);
});

test("two plugins of one name each show their own settings", () => {
  const rows = [row("chat/demo", field("a", "boolean")), row("image/demo", field("b", "boolean"))]
    .map((r) => ({ ...r, name: "demo" }));
  const [found] = pluginSwitches({ name: "demo", path: "/plugins/image/demo", runtime_status: "enabled" }, rows);
  assert.deepEqual([found.plugin, found.key], ["image/demo", "b"]);
  assert.deepEqual(pluginSwitches({ name: "demo", runtime_status: "enabled" }, rows), []);
});

test("settings are read and written for the gateway's own profile, as the plugin list is", async () => {
  const urls: string[] = [];
  globalThis.fetch = (async (url: string) => (urls.push(url), Response.json({ plugins: [] }))) as typeof fetch;
  await plugins();
  assert.deepEqual(urls, ["/api/dashboard/plugins/hub"]);

  const list = gatewayWith({ plugins: [row("group/demo-plugin", field("alerts", "boolean"))] });
  const [setting] = pluginSwitches({ ...demo, path: "/plugins/group/demo-plugin" }, await pluginRows(list));
  assert.deepEqual(list.calls, [["plugins.manage", { action: "list" }]]);

  // The value shown afterwards is the answer's.
  const write = gatewayWith({ ok: true, plugin: row("group/demo-plugin", field("alerts", "boolean", { value: false })) });
  const shown: unknown[] = [];
  const saved: PluginSwitch[] = [];
  await setPluginSwitch(write, setting, true, (on) => shown.push(on), (s) => saved.push(s));
  assert.deepEqual(write.calls, [["plugins.manage", { action: "settings", key: "group/demo-plugin", values: { alerts: true } }]]);
  assert.deepEqual(shown, [true, null]);
  assert.deepEqual(saved, [{ ...setting, on: false }]);
});

test("a refused write goes back to the old value and passes the error on", async () => {
  const setting = pluginSwitches(demo, [row("demo-plugin", field("alerts", "boolean"))])[0];
  const shown: unknown[] = [];
  await assert.rejects(
    setPluginSwitch(gatewayWith(new RpcError(4021, "not allowed")), setting, true, (on) => shown.push(on), () => assert.fail("nothing was saved")),
    /not allowed/,
  );
  assert.deepEqual(shown, [true, null]);
});

test("a saved setting leaves the others as they are", () => {
  const rows = [row("demo-plugin", field("alerts", "boolean", { value: false }), field("digest", "boolean", { value: true })), row("other-plugin", field("alerts", "boolean"))];
  const after = withPluginSwitch(rows, { plugin: "demo-plugin", key: "alerts", label: "ALERTS", on: true });
  assert.deepEqual(pluginSwitches(demo, after).map((s) => s.on), [true, true]);
  assert.equal(after[1], rows[1]);
});

test("a Hermes without plugin settings shows nothing and no error", async () => {
  assert.deepEqual(await pluginRows(gatewayWith(new RpcError(-32601, "Method not found"))), []);
  await assert.rejects(pluginRows(gatewayWith(new RpcError(5026, "broken"))), /broken/);
});

test("a plugin that stays loaded until a restart says so", async () => {
  globalThis.fetch = (async () => Response.json({ ok: true, restart_required: true })) as typeof fetch;
  assert.equal(pluginNote(false, await setPluginEnabled("demo-plugin", false)), t.pluginRestart);
  assert.equal(pluginNote(false, { restart_required: false }), t.pluginDisabled);
  assert.equal(pluginNote(true, {}), t.pluginEnabled);
});
