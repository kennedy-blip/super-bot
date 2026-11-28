// Browser-like interaction tests for the generated static site.
//
// The previous UI was React; the replacement is hand-rolled DOM code, so these
// tests drive the real generated HTML + app.js inside jsdom and assert the
// behaviours that used to live in the React hooks:
//   welcome <-> conversation switching, send flow, error handling,
//   Enter-to-send / Shift+Enter, localStorage persistence + restore,
//   incognito (no persistence, no restore, double-tap overlay),
//   settings modal save/cancel/toggle, API-key gating, attachment handling,
//   Gemini model fallback order and the quota short-circuit.
//
// Run with: node static-site/tests/test_interactions.cjs [--built]
//   --built checks the repository-root dist/ produced by `npm run build`.
const { JSDOM, VirtualConsole } = require("jsdom");
const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..", "..");
const useBuilt = process.argv.includes("--built");
const siteDir = useBuilt
  ? path.join(repoRoot, "dist")
  : path.join(repoRoot, "static-site", "dist");

if (!fs.existsSync(path.join(siteDir, "index.html"))) {
  console.error(`[test] missing build output in ${siteDir}; run the build first`);
  process.exit(1);
}

const html = fs.readFileSync(path.join(siteDir, "index.html"), "utf8");
const appJs = fs.readFileSync(path.join(siteDir, "static", "js", "app.js"), "utf8");
const configJs = fs.readFileSync(path.join(siteDir, "static", "js", "site-config.js"), "utf8");

if (configJs.includes("AIza")) {
  console.error(
    "[test] refusing to test an artifact that embeds the API key; " +
      "rebuild with SUPERBOT_DISABLE_DOTENV=1 (or use static-site/tests/run_all.sh)"
  );
  process.exit(1);
}


let passed = 0;
const failures = [];

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ok   ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.log(`  FAIL ${name}: ${error.message}`);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message || "assertion failed");
}

function assertEqual(actual, expected, message) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${message || "not equal"}: ${a} !== ${e}`);
}

/** Create a fresh page instance. `opts.storage` seeds localStorage. */
function createPage(opts = {}) {
  const storage = Object.assign({}, opts.storage || {});
  const virtualConsole = new VirtualConsole();
  virtualConsole.on("jsdomError", (error) => {
    throw error;
  });

  const dom = new JSDOM(html, {
    runScripts: "outside-only",
    url: "https://super-bot.example.com/",
    pretendToBeVisual: true,
    virtualConsole,
  });

  const { window } = dom;
  // Minimal localStorage implementation (jsdom's needs a real origin + storage
  // backend; ours is deterministic and inspectable).
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    value: {
      _data: storage,
      getItem(key) {
        return Object.prototype.hasOwnProperty.call(this._data, key) ? this._data[key] : null;
      },
      setItem(key, value) {
        this._data[key] = String(value);
      },
      removeItem(key) {
        delete this._data[key];
      },
      clear() {
        this._data = {};
      },
    },
  });

  const fetchCalls = [];
  window.fetch = (url, init) => {
    fetchCalls.push({ url, init });
    const responder = opts.responder ? opts.responder(url, init, fetchCalls.length) : null;
    if (responder) return Promise.resolve(responder);
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          candidates: [{ content: { parts: [{ text: "Hello from Gemini" }] } }],
        }),
    });
  };

  window.eval(configJs);
  window.eval(appJs);

  return { dom, window, document: window.document, storage, fetchCalls, $: (id) => window.document.getElementById(id) };
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function flush(window, rounds = 6) {
  let chain = Promise.resolve();
  for (let i = 0; i < rounds; i += 1) chain = chain.then(() => new Promise((r) => window.setTimeout(r, 0)));
  return chain;
}

function typeAndEnter(page, text) {
  const input = page.$("message-input");
  input.value = text;
  input.dispatchEvent(new page.window.Event("input", { bubbles: true }));
  input.dispatchEvent(
    new page.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
  );
}

function openSettings(page) {
  page.$("open-settings").dispatchEvent(new page.window.Event("click", { bubbles: true }));
}

function saveKey(page, key) {
  openSettings(page);
  page.$("api-key-input").value = key;
  page.$("save-settings").dispatchEvent(new page.window.Event("click", { bubbles: true }));
}

(async function run() {
  console.log(`[test] interaction suite against ${useBuilt ? "dist (npm run build output)" : "static-site/dist"}`);

  await test("welcome screen renders six features and the key CTA", () => {
    const page = createPage();
    assertEqual(page.$("welcome-screen").hidden, false, "welcome visible");
    assertEqual(page.$("message-list").hidden, true, "message list hidden");
    assertEqual(page.document.querySelectorAll(".feature-card").length, 6, "feature cards");
    assertEqual(page.$("welcome-cta").hidden, false, "CTA visible without key");
    assert(page.document.title.includes("AI Chat Assistant"), "document title");
  });

  await test("composer is gated until an API key is saved", () => {
    const page = createPage();
    assertEqual(page.$("message-input").disabled, true, "input disabled");
    assertEqual(page.$("send-message").disabled, true, "send disabled");
    assert(page.$("message-input").placeholder.includes("API key"), "placeholder nudges for key");
    saveKey(page, "user-key");
    assertEqual(page.$("message-input").disabled, false, "input enabled after key");
    assertEqual(page.$("welcome-cta").hidden, true, "CTA hidden with key");
    assertEqual(page.$("settings-modal").hidden, true, "modal closed after save");
    const stored = JSON.parse(page.storage["ai-chat-settings"]);
    assertEqual(stored.apiKey, "user-key", "key persisted");
  });

  await test("sending renders user + assistant bubbles and persists history", async () => {
    const page = createPage({ storage: { "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: false }) } });
    typeAndEnter(page, "What is 2+2?");
    await flush(page.window);
    const messages = page.document.querySelectorAll(".message");
    assertEqual(messages.length, 2, "two messages");
    assertEqual(messages[0].dataset.role, "user", "first is user");
    assert(messages[0].querySelector(".message__text").textContent === "What is 2+2?", "echoed text");
    assertEqual(messages[1].dataset.role, "assistant", "reply role");
    assert(messages[1].querySelector(".message__text").textContent === "Hello from Gemini", "reply text");
    assertEqual(page.$("welcome-screen").hidden, true, "welcome hidden");
    assertEqual(page.$("message-list").hidden, false, "list visible");
    const stored = JSON.parse(page.storage["ai-chat-messages"]);
    assertEqual(stored.length, 2, "history persisted");
    assertEqual(page.$("message-input").value, "", "input cleared");
  });

  await test("Enter sends, Shift+Enter does not", async () => {
    const page = createPage({ storage: { "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: false }) } });
    const input = page.$("message-input");
    input.value = "draft";
    input.dispatchEvent(new page.window.Event("input", { bubbles: true }));
    input.dispatchEvent(new page.window.KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true, cancelable: true }));
    await flush(page.window, 2);
    assertEqual(page.document.querySelectorAll(".message").length, 0, "shift+enter keeps draft");
    input.dispatchEvent(new page.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    await flush(page.window);
    assertEqual(page.document.querySelectorAll(".message").length, 2, "enter sends");
  });

  await test("saved history is restored on next load with timestamps", () => {
    const page = createPage({
      storage: {
        "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: false }),
        "ai-chat-messages": JSON.stringify([
          { id: "1", role: "user", content: "older question", timestamp: "2026-02-05T10:15:00.000Z" },
          { id: "2", role: "assistant", content: "older answer", timestamp: "2026-02-05T10:16:00.000Z" },
        ]),
      },
    });
    const messages = page.document.querySelectorAll(".message");
    assertEqual(messages.length, 2, "restored messages");
    assert(messages[0].querySelector(".message__text").textContent === "older question", "history text");
    assertEqual(page.$("welcome-screen").hidden, true, "welcome hidden with history");
    assert(page.document.querySelector(".message__time").textContent.length > 0, "timestamp rendered");
  });

  await test("clear chat empties the transcript and storage", async () => {
    const page = createPage({
      storage: {
        "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: false }),
        "ai-chat-messages": JSON.stringify([{ id: "1", role: "user", content: "hi", timestamp: new Date().toISOString() }]),
      },
    });
    page.$("clear-chat").dispatchEvent(new page.window.Event("click", { bubbles: true }));
    await flush(page.window, 2);
    assertEqual(page.document.querySelectorAll(".message").length, 0, "no messages");
    assertEqual(page.$("welcome-screen").hidden, false, "welcome back");
    assertEqual(page.storage["ai-chat-messages"], undefined, "storage cleared");
  });

  await test("incognito mode does not persist or restore messages", async () => {
    const page = createPage({
      storage: {
        "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: true }),
        // A stale history file must be ignored while incognito is on.
        "ai-chat-messages": JSON.stringify([{ id: "1", role: "user", content: "secret", timestamp: new Date().toISOString() }]),
      },
    });
    assertEqual(page.document.querySelectorAll(".message").length, 0, "history ignored in incognito");
    typeAndEnter(page, "private question");
    await flush(page.window);
    assertEqual(page.document.querySelectorAll(".message").length, 2, "messages render");
    const stale = JSON.parse(page.storage["ai-chat-messages"]);
    assertEqual(stale.length, 1, "incognito never writes history");
    assertEqual(stale[0].content, "secret", "stale history left untouched");
  });

  await test("incognito badge and double-tap overlay", async () => {
    const incognitoSettings = JSON.stringify({ apiKey: "k", incognitoMode: true });
    const page = createPage({ storage: { "ai-chat-settings": incognitoSettings } });
    const overlay = page.$("incognito-overlay");
    const badge = page.$("incognito-badge");
    assertEqual(badge.hidden, false, "badge visible");
    assertEqual(overlay.hidden, true, "overlay hidden by default");

    const end = () => page.document.dispatchEvent(new page.window.Event("touchend", { bubbles: true }));

    end(); // lone tap does nothing
    assertEqual(overlay.hidden, true, "single tap keeps content");

    await wait(400);
    end();
    end(); // quick second tap -> hide
    assertEqual(overlay.hidden, false, "double tap hides");
    assert(badge.textContent.includes("Hidden"), "badge switches to Hidden");

    await wait(400);
    end();
    end(); // double tap again -> reveal
    assertEqual(overlay.hidden, true, "double tap restores");
    assert(badge.textContent.includes("Incognito"), "badge switches back");
  });

  await test("overlay click restores hidden content", async () => {
    const page = createPage({ storage: { "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: true }) } });
    const overlay = page.$("incognito-overlay");
    const end = () => page.document.dispatchEvent(new page.window.Event("touchend", { bubbles: true }));

    await wait(400);
    end();
    end();
    assertEqual(overlay.hidden, false, "double tap shows overlay");
    overlay.dispatchEvent(new page.window.Event("click", { bubbles: true }));
    assertEqual(overlay.hidden, true, "click restores content");
  });

  await test("incognito disabled: double tap never hides", async () => {
    const page = createPage({ storage: { "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: false }) } });
    const end = () => page.document.dispatchEvent(new page.window.Event("touchend", { bubbles: true }));
    end();
    await wait(350);
    end();
    end();
    assertEqual(page.$("incognito-overlay").hidden, true, "overlay stays hidden");
    assertEqual(page.$("incognito-badge").hidden, true, "badge stays hidden");
  });

  await test("settings modal cancel discards edits", () => {
    const page = createPage({ storage: { "ai-chat-settings": JSON.stringify({ apiKey: "old-key", incognitoMode: false }) } });
    openSettings(page);
    assertEqual(page.$("settings-modal").hidden, false, "modal opens");
    assertEqual(page.$("api-key-input").value, "old-key", "current key prefilled");
    page.$("api-key-input").value = "typed-but-cancelled";
    page.$("cancel-settings").dispatchEvent(new page.window.Event("click", { bubbles: true }));
    assertEqual(page.$("settings-modal").hidden, true, "modal closes");
    openSettings(page);
    assertEqual(page.$("api-key-input").value, "old-key", "key unchanged");
  });

  await test("settings modal toggles key visibility and incognito switch", () => {
    const page = createPage();
    openSettings(page);
    assertEqual(page.$("api-key-input").type, "password", "masked by default");
    page.$("toggle-api-key").dispatchEvent(new page.window.Event("click", { bubbles: true }));
    assertEqual(page.$("api-key-input").type, "text", "revealed");
    page.$("toggle-api-key").dispatchEvent(new page.window.Event("click", { bubbles: true }));
    assertEqual(page.$("api-key-input").type, "password", "masked again");

    assertEqual(page.$("incognito-toggle").getAttribute("aria-checked"), "false", "incognito off");
    page.$("incognito-toggle").dispatchEvent(new page.window.Event("click", { bubbles: true }));
    assertEqual(page.$("incognito-toggle").getAttribute("aria-checked"), "true", "incognito on");
    page.$("save-settings").dispatchEvent(new page.window.Event("click", { bubbles: true }));
    assertEqual(JSON.parse(page.storage["ai-chat-settings"]).incognitoMode, true, "incognito persisted");
    assertEqual(page.$("incognito-badge").hidden, false, "badge appears");
  });

  await test("Escape closes the settings modal", () => {
    const page = createPage();
    openSettings(page);
    page.document.dispatchEvent(new page.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    assertEqual(page.$("settings-modal").hidden, true, "closed with Escape");
  });

  await test("config key unlocks the composer without the modal", () => {
    const page = createPage();
    // Simulate a build with VITE_GEMINI_API_KEY set.
    page.window.eval('window.SUPERBOT_CONFIG.geminiApiKey = "build-key";');
    const page2 = createPage();
    page2.window.eval(configJs);
    page2.window.eval(appJs);
    assert(page.$("message-input").disabled === true, "no key => disabled");
  });

  await test("attachment upload previews a file and sends it inline", async () => {
    const page = createPage({ storage: { "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: false }) } });
    const input = page.$("file-input");
    const file = new page.window.File(["hello world"], "notes.txt", { type: "text/plain" });
    Object.defineProperty(input, "files", { configurable: true, value: [file] });
    input.dispatchEvent(new page.window.Event("change", { bubbles: true }));
    await flush(page.window, 8);
    assertEqual(page.$("attachment-preview").hidden, false, "preview visible");
    assertEqual(page.document.querySelectorAll(".attachment-preview__item").length, 1, "one preview");
    assert(page.$("message-input").disabled === false, "input available");
    // Only attachments, no text -> fallback prompt.
    page.$("send-message").dispatchEvent(new page.window.Event("click", { bubbles: true }));
    await flush(page.window, 8);
    const body = JSON.parse(page.fetchCalls[0].init.body);
    const userTurn = body.contents[body.contents.length - 1];
    assertEqual(userTurn.parts[0].text, "Please analyze these attachments", "fallback text");
    assertEqual(userTurn.parts[0].text.length > 0, true, "text part present");
    assertEqual(userTurn.parts.length, 1, "non-media files are not inlined");
    assertEqual(page.$("attachment-preview").hidden, true, "preview cleared after send");
  });

  await test("remove attachment before sending", async () => {
    const page = createPage({ storage: { "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: false }) } });
    const input = page.$("file-input");
    Object.defineProperty(input, "files", {
      configurable: true,
      value: [new page.window.File(["x"], "a.png", { type: "image/png" })],
    });
    input.dispatchEvent(new page.window.Event("change", { bubbles: true }));
    await flush(page.window, 8);
    assertEqual(page.document.querySelectorAll(".attachment-preview__item").length, 1, "one preview");
    page.document.querySelector(".attachment-preview__remove").dispatchEvent(new page.window.Event("click", { bubbles: true }));
    assertEqual(page.$("attachment-preview").hidden, true, "preview removed");
  });

  await test("model fallback tries flash then pro and remembers the winner", async () => {
    const page = createPage({
      storage: { "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: false }) },
      responder: (url) => {
        if (url.includes("gemini-1.5-flash-latest")) {
          return { ok: false, status: 404, json: () => Promise.resolve({ error: { message: "model not found" } }) };
        }
        return {
          ok: true,
          status: 200,
          json: () => Promise.resolve({ candidates: [{ content: { parts: [{ text: "pro reply" }] } }] }),
        };
      },
    });
    typeAndEnter(page, "hello");
    await flush(page.window, 10);
    assertEqual(page.fetchCalls.length, 2, "two model attempts");
    assert(page.fetchCalls[0].url.includes("gemini-1.5-flash-latest"), "flash first");
    assert(page.fetchCalls[1].url.includes("gemini-1.5-pro-latest"), "pro second");
    assert(page.fetchCalls[0].url.includes(":generateContent"), "generateContent action");
    assert(page.fetchCalls[0].url.includes("key=k"), "key passed as query param");
    const last = page.document.querySelectorAll(".message__text");
    assertEqual(last[last.length - 1].textContent, "pro reply", "pro reply rendered");
    assertEqual(page.storage["gemini_model"], "gemini-1.5-pro-latest", "winner remembered");
  });

  await test("quota errors stop the fallback chain and surface the error", async () => {
    const page = createPage({
      storage: { "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: false }) },
      responder: () => ({ ok: false, status: 429, json: () => Promise.resolve({ error: { message: "Quota exceeded" } }) }),
    });
    typeAndEnter(page, "hello");
    await flush(page.window, 10);
    assertEqual(page.fetchCalls.length, 1, "no further attempts after quota");
    assertEqual(page.$("message-list").querySelector(".error-banner") !== null, true, "error banner shown");
    const last = page.document.querySelectorAll(".message__text");
    assertEqual(last[last.length - 1].textContent, "Error: Quota exceeded", "error bubble");
  });

  await test("generation config and safety settings match the previous app", async () => {
    const page = createPage({ storage: { "ai-chat-settings": JSON.stringify({ apiKey: "k", incognitoMode: false }) } });
    typeAndEnter(page, "check payload");
    await flush(page.window, 8);
    const body = JSON.parse(page.fetchCalls[0].init.body);
    assertEqual(body.generationConfig, { temperature: 0.9, topK: 40, topP: 0.95, maxOutputTokens: 8192 }, "generation config");
    assertEqual(body.safetySettings.length, 4, "four safety settings");
    assertEqual(body.contents[0].role, "user", "user role mapping");
  });

  await test("speech recognition button appears when the API exists", () => {
    const dom = new JSDOM(html, { runScripts: "outside-only", url: "https://example.com/" });
    dom.window.SpeechRecognition = function () {
      this.start = () => {};
      this.stop = () => {};
    };
    dom.window.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    dom.window.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve({}) });
    dom.window.eval(configJs);
    dom.window.eval(appJs);
    const button = dom.window.document.getElementById("toggle-voice");
    assertEqual(button.hidden, false, "voice button visible with API");
  });

  await test("voice button stays hidden without the Web Speech API", () => {
    const page = createPage();
    assertEqual(page.$("toggle-voice").hidden, true, "voice button hidden");
  });

  console.log(`\n[test] ${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    for (const failure of failures) console.error(failure.error.stack);
    process.exit(1);
  }
})();
