import { test } from "node:test";
import assert from "node:assert/strict";
import { openSite } from "./site.mjs";

for (const method of ["vault.save_login", "vault.unlock_prompt", "vault.code", "secret"]) {
  test(method + " stays out of chat and the inbox, settles on the original request", async t => {
    const login = method === "vault.save_login";
    const { page, state } = await openSite(t, {
      lastChat: true, profile: "work",
      rpc(name) {
        if (name === "session.resume") return {result: { session_id:"runtime", stored_session_id:"example",
          open_requests: [{id:"ask", method, params:{session_id:"runtime",origin:"https://example.invalid", site:"Private site"}}] }};
      }
    });
    const card = page.locator(".tl-credential");
    await card.waitFor();
    if (login) await card.getByLabel(/Email/).fill("qa-account");
    const field = card.locator("input[type=password]");
    if (method !== "secret") await field.fill("fixture-secret");
    await page.locator('.tl-mode button[title="Inbox"]:visible').first().click();
    const panel = page.locator(".tl-notices").last();
    await panel.getByText("Credentials required").first().waitFor();
    assert.doesNotMatch(await panel.innerText(), /fixture-secret|example.invalid|Private site|qa-account/);
    await panel.locator(".tl-nitem-open").filter({hasText: "Credentials required"}).first().click();
    await card.waitFor();
    if (login) await card.getByLabel(/Email/).fill("qa-account");
    if (method !== "secret") await field.fill("fixture-secret");
    if (method === "secret") {
      await card.getByRole("button", {name:"Open", exact:true}).click();
      await page.locator("#tl-env-value").fill("fixture-secret");
      await page.locator(".tl-env-dialog .tl-primary").click();
    } else await card.locator("button[type=submit]").click();
    await card.waitFor({ state: "hidden" });
    assert.equal(state.answers.length, 1);
    assert.equal(state.answers[0].id, "ask");
    assert.equal(state.answers[0].result.value, login ? JSON.stringify({identifier:"qa-account",password:"fixture-secret"}) : "fixture-secret");
    assert.doesNotMatch(await page.evaluate(() => JSON.stringify([localStorage,sessionStorage])), /fixture-secret|qa-account/);
    assert.doesNotMatch(await page.locator("body").innerText(), /fixture-secret|qa-account/);
  });
}

test("a suspicious origin can only be declined and never receives account data", async t => {
  const { page, state } = await openSite(t, {
    lastChat:true,
    rpc(method) {
      if (method === "session.resume") return {result:{session_id:"runtime", stored_session_id:"example",
        open_requests:[{id:"foreign", method:"vault.save_login", params:{session_id:"runtime",origin:"https://trusted.invalid@elsewhere.invalid"}}]}};
    }
  });
  const card = page.locator(".tl-credential");
  await card.getByRole("alert").waitFor();
  assert.equal(await card.locator("input").count(), 0);
  await card.getByText("Decline", {exact:true}).click();
  await card.waitFor({state:"hidden"});
  assert.deepEqual(state.answers.map(row => row.result.value), [""]);
});

test("the chat shortcut fixes the profile and a refused key never renders the validation body", async t => {
  const calls = [];
  const { page } = await openSite(t, {
    lastChat:true, profile:"alice",
    rpc(method,params) {
      if (method === "session.resume") return {result:{session_id:"example"}};
      if (method === "vault.list") { calls.push(params.profile); return {result:{items:[]}}; }
    },
    intercept(method,path) {
      if (path === "/api/env") return {json:{XAI_API_KEY:{provider:"xai",category:"provider",provider_primary:true}}};
      if (path === "/api/providers/validate") return {json:{ok:false,reachable:true,message:"echoed-fixture-key"}};
    }
  });
  await page.locator(".tl-head-controls .tl-chip:visible").last().click();
  await page.locator(".tl-model-menu").getByText(/Keys and website logins · alice/).click();
  const first = page.locator(".tl-mgmt-body > .tl-mgmt-stack > :first-child");
  await first.getByText("Default model", { exact: true }).waitFor();
  await first.getByText("Thinking for new chats", { exact: true }).waitFor();
  await page.getByRole("button",{name:/Keys and website logins · alice/}).click();
  await page.getByText("No saved website logins").waitFor();
  assert.deepEqual(calls, ["alice"]);
  await page.getByRole("button",{name:"+ Add key",exact:true}).click();
  await page.getByRole("button",{name:"Add key",exact:true}).click();
  const entry = page.locator(".tl-key-entry");
  await entry.locator("input[type=password]").fill("echoed-fixture-key");
  await entry.getByRole("button",{name:"Test",exact:true}).click();
  await entry.getByText(/Reached the provider/).waitFor();
  assert.doesNotMatch(await entry.innerText(), /echoed-fixture-key/);
});
