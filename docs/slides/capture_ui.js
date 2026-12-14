// Screenshot the running assistant UI with a real answered question (for the demo slide).
// Usage: node capture_ui.js "<question>" <output.png>   (the app must be running on http://127.0.0.1:7860)
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const APP_URL = "http://127.0.0.1:7860/?__theme=light";
const DEBUG_PORT = 9333;
const ANSWER_TIMEOUT_MS = 90_000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect() {
  for (let attempt = 0; attempt < 50; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${DEBUG_PORT}/json`)).json();
      const page = targets.find((t) => t.type === "page");
      if (page) return new WebSocket(page.webSocketDebuggerUrl);
    } catch {
      // Chrome is still starting
    }
    await sleep(200);
  }
  throw new Error("Chrome DevTools endpoint did not come up");
}

function devtoolsClient(socket) {
  let nextId = 0;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (pending.has(message.id)) {
      pending.get(message.id)(message.result);
      pending.delete(message.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = ++nextId;
      pending.set(id, resolve);
      socket.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) =>
    (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value;
  return { send, evaluate };
}

async function main() {
  const [question, output] = process.argv.slice(2);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "capture-"));
  const chrome = spawn(CHROME, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=1500,1050",
    `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`, APP_URL,
  ]);
  try {
    const socket = await connect();
    await new Promise((resolve) => (socket.onopen = resolve));
    const { send, evaluate } = devtoolsClient(socket);

    while (!(await evaluate("!!document.querySelector('textarea')"))) await sleep(300);
    await evaluate(`(() => {
      const box = document.querySelector('textarea');
      box.value = ${JSON.stringify(question)};
      box.dispatchEvent(new Event('input', { bubbles: true }));
      [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Send').click();
    })()`);

    const deadline = Date.now() + ANSWER_TIMEOUT_MS;
    while (!(await evaluate("document.body.innerText.includes('Sources')"))) {
      if (Date.now() > deadline) throw new Error("No answer appeared in time");
      await sleep(500);
    }
    await sleep(1000);
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(output, Buffer.from(data, "base64"));
    console.log(`saved ${output}`);
    socket.close();
  } finally {
    chrome.kill();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
