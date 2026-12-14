// Record live screen captures of the running assistant for the teaser video and the README screenshots.
// A scripted, visible cursor types and clicks in the real app; model waits are cut so each clip stays short.
//
// Usage (the app must be running: uv run python app.py):
//   node docs/teaser/record_demo.mjs "<voice question .wav>" [scene ...]
// Records every scene, or only the scenes named (dialect, voice, upload, refusal, diagnostics). Writes docs/teaser/assets/*.mp4, docs/teaser/assets/voice_answer.wav, docs/teaser/assets/clips.json
// and docs/media/*.png.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(HERE, "assets");
const SCREENSHOTS = path.join(HERE, "..", "media");
const NOTICE_IMAGE = path.join(HERE, "inputs", "branch_notice.png");
const APP_AUDIO_DIR = path.join(HERE, "..", "..", "data", "audio_out"); // where the app writes spoken answers

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const APP_URL = "http://127.0.0.1:7860/?__theme=light";
const DEBUG_PORT = 9335;
const VIEWPORT = { width: 1600, height: 1000 };
const ANSWER_TIMEOUT_MS = 120_000;
const CUT_HOLD_SECONDS = 0.25; // how long the last frame before a cut stays on screen
const END_HOLD_SECONDS = 2.5; // how long a clip's final frame stays on screen
const MIN_FRAME_SECONDS = 1 / 30; // the screenshot taken at a cut is timed by estimate, so keep every frame on screen

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------- Chrome DevTools connection ----------

class DevTools {
  #socket;
  #nextId = 0;
  #pending = new Map();
  #listeners = new Map();

  static async connect(port) {
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        const page = targets.find((target) => target.type === "page");
        if (page) {
          const socket = new WebSocket(page.webSocketDebuggerUrl);
          await new Promise((resolve) => (socket.onopen = resolve));
          return new DevTools(socket);
        }
      } catch {
        // Chrome is still starting
      }
      await sleep(200);
    }
    throw new Error("Chrome DevTools endpoint did not come up");
  }

  constructor(socket) {
    this.#socket = socket;
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (this.#pending.has(message.id)) {
        this.#pending.get(message.id)(message.result);
        this.#pending.delete(message.id);
      } else if (this.#listeners.has(message.method)) {
        this.#listeners.get(message.method)(message.params);
      }
    };
  }

  send(method, params = {}) {
    return new Promise((resolve) => {
      const id = ++this.#nextId;
      this.#pending.set(id, resolve);
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }

  on(method, listener) {
    this.#listeners.set(method, listener);
  }

  async evaluate(expression) {
    const { result } = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    return result.value;
  }

  async elementHandle(expression) {
    const { result } = await this.send("Runtime.evaluate", { expression });
    return result.objectId;
  }

  close() {
    this.#socket.close();
  }
}

// ---------- screencast recorder ----------

class ScreenRecorder {
  #devtools;
  #frames = [];
  #marks = {};
  #recording = false;
  #clockOffset = 0; // screencast timestamps run on Chrome's clock, not Date.now()
  #frameDir;

  constructor(devtools) {
    this.#devtools = devtools;
    devtools.on("Page.screencastFrame", (frame) => this.#onFrame(frame));
  }

  async start(name) {
    this.name = name;
    this.#frames = [];
    this.#marks = {};
    this.#frameDir = fs.mkdtempSync(path.join(os.tmpdir(), `frames-${name}-`));
    this.#recording = true;
    await this.#devtools.send("Page.startScreencast", {
      format: "jpeg", quality: 90, maxWidth: VIEWPORT.width, maxHeight: VIEWPORT.height, everyNthFrame: 1,
    });
  }

  /** Stop keeping frames (a model is thinking); the clip jumps straight to what is on screen after resume(). */
  pause() {
    this.#recording = false;
  }

  /** Keep frames again. The page may not change for a while, so take the first frame now: the state the cut jumps to. */
  async resume() {
    const { data } = await this.#devtools.send("Page.captureScreenshot", { format: "jpeg", quality: 90 });
    this.#keepFrame(data, Date.now() / 1000 + this.#clockOffset, true);
    this.#recording = true; // only now, so no frame that arrived during the screenshot lands before the cut
  }

  /** Name the moment the next kept frame shows, e.g. when the spoken answer starts. */
  mark(name) {
    this.#marks[name] = this.#frames.length;
  }

  async stop() {
    await this.#devtools.send("Page.stopScreencast");
    const durations = this.#frames.map((frame, i) => {
      const next = this.#frames[i + 1];
      if (!next) return END_HOLD_SECONDS;
      return next.afterCut ? CUT_HOLD_SECONDS : Math.max(next.timestamp - frame.timestamp, MIN_FRAME_SECONDS);
    });
    const startOf = (index) => durations.slice(0, index).reduce((sum, d) => sum + d, 0);
    const list = this.#frames.map((frame, i) => `file '${frame.file.replaceAll("\\", "/")}'\nduration ${durations[i].toFixed(3)}`);
    const listFile = path.join(this.#frameDir, "frames.txt");
    fs.writeFileSync(listFile, list.join("\n"));

    const output = path.join(ASSETS, `${this.name}.mp4`);
    execFileSync("ffmpeg", [
      "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listFile,
      "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "18", "-movflags", "+faststart", output,
    ]);
    fs.rmSync(this.#frameDir, { recursive: true, force: true });
    const marks = Object.fromEntries(Object.entries(this.#marks).map(([name, index]) => [name, +startOf(index).toFixed(2)]));
    return { file: `assets/${this.name}.mp4`, duration: mediaDuration(output), marks };
  }

  #onFrame({ data, metadata, sessionId }) {
    this.#devtools.send("Page.screencastFrameAck", { sessionId });
    this.#clockOffset = metadata.timestamp - Date.now() / 1000;
    if (this.#recording) this.#keepFrame(data, metadata.timestamp, false);
  }

  #keepFrame(base64Jpeg, timestamp, afterCut) {
    const file = path.join(this.#frameDir, `${String(this.#frames.length).padStart(5, "0")}.jpg`);
    fs.writeFileSync(file, Buffer.from(base64Jpeg, "base64"));
    this.#frames.push({ file, timestamp, afterCut });
  }
}

function mediaDuration(file) {
  const seconds = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file]);
  return +Number(seconds.toString().trim()).toFixed(2);
}

// ---------- the scripted user: a visible cursor that moves, clicks and types ----------

const PAGE_HELPERS = `
window.__demo = {
  find(spec) {
    const visible = (el) => el && el.offsetParent !== null;
    if (spec.css) return [...document.querySelectorAll(spec.css)].find(visible);
    if (spec.label) return [...document.querySelectorAll('[aria-label="' + spec.label + '"]')].find(visible);
    if (spec.tab) return [...document.querySelectorAll('[role=tab]')].find((el) => el.innerText.trim() === spec.tab);
    return [...document.querySelectorAll('button, [role=tab]')].find((el) => visible(el) && el.innerText.trim() === spec.text);
  },
  installCursor() {
    if (document.getElementById('demo-cursor')) return;
    const style = document.createElement('style');
    style.textContent = \`
      #demo-cursor { position: fixed; left: 0; top: 0; z-index: 2147483647; pointer-events: none;
        transition: transform 650ms cubic-bezier(.45,.05,.25,1); transform: translate(800px, 520px); }
      .demo-ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 44px; height: 44px;
        margin: -22px 0 0 -22px; border-radius: 50%; background: rgba(106,47,176,.35); border: 2px solid #6A2FB0;
        animation: demo-ripple 520ms ease-out forwards; }
      @keyframes demo-ripple { from { transform: scale(.3); opacity: 1 } to { transform: scale(1.6); opacity: 0 } }\`;
    document.head.appendChild(style);
    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    cursor.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2l15 11-6.5 1.2L16 21l-2.8 1.3-3.6-6.9L4 20z" fill="#1d1d1f" stroke="#fff" stroke-width="1.4"/></svg>';
    document.body.appendChild(cursor);
  },
  moveTo(spec) {
    const box = window.__demo.find(spec).getBoundingClientRect();
    const x = box.left + Math.min(box.width / 2, 160), y = box.top + box.height / 2;
    document.getElementById('demo-cursor').style.transform = 'translate(' + x + 'px, ' + y + 'px)';
    return { x, y };
  },
  scrollToBottom() {
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  },
  ripple(x, y) {
    const ring = document.createElement('div');
    ring.className = 'demo-ripple';
    ring.style.left = x + 'px';
    ring.style.top = y + 'px';
    document.body.appendChild(ring);
    setTimeout(() => ring.remove(), 600);
  },
};`;

class DemoUser {
  constructor(devtools) {
    this.devtools = devtools;
  }

  async open() {
    await this.devtools.send("Page.enable");
    await this.devtools.send("Emulation.setDeviceMetricsOverride", { ...VIEWPORT, deviceScaleFactor: 1, mobile: false });
    await this.devtools.send("Page.navigate", { url: APP_URL });
    await this.waitFor("!!document.querySelector('textarea')", 30_000);
    await sleep(1500);
    await this.devtools.evaluate(PAGE_HELPERS + "window.__demo.installCursor();");
  }

  async moveTo(spec) {
    const point = await this.devtools.evaluate(`window.__demo.moveTo(${JSON.stringify(spec)})`);
    await sleep(750);
    return point;
  }

  async click(spec) {
    const { x, y } = await this.moveTo(spec);
    await this.devtools.evaluate(`window.__demo.ripple(${x}, ${y}); window.__demo.find(${JSON.stringify(spec)}).click()`);
    await sleep(400);
  }

  async type(spec, text) {
    await this.click(spec);
    for (const character of text) {
      await this.devtools.evaluate(`(() => {
        const box = window.__demo.find(${JSON.stringify(spec)});
        box.value += ${JSON.stringify(character)};
        box.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await sleep(70);
    }
    await sleep(300);
  }

  async attachFile(inputExpression, filePath) {
    const objectId = await this.devtools.elementHandle(inputExpression);
    await this.devtools.send("DOM.setFileInputFiles", { files: [filePath], objectId });
  }

  async waitFor(condition, timeoutMs = ANSWER_TIMEOUT_MS) {
    const deadline = Date.now() + timeoutMs;
    while (!(await this.devtools.evaluate(condition))) {
      if (Date.now() > deadline) throw new Error(`Timed out waiting for: ${condition}`);
      await sleep(300);
    }
  }

  /** Wait until the page text changes, then stays unchanged for a moment (the answer is complete). */
  async waitForAnswer() {
    const before = await this.devtools.evaluate("document.body.innerText");
    await this.waitFor(`document.body.innerText !== ${JSON.stringify(before)}`);
    let last = "";
    let stableSince = Date.now();
    for (const deadline = Date.now() + ANSWER_TIMEOUT_MS; Date.now() < deadline; await sleep(300)) {
      const busy = await this.devtools.evaluate("!!document.querySelector('.eta-bar, .progress-text, .wrap.pending')");
      const text = await this.devtools.evaluate("document.body.innerText");
      if (text !== last || busy) {
        last = text;
        stableSince = Date.now();
      } else if (Date.now() - stableSince > 2000) {
        return;
      }
    }
    throw new Error("The answer did not settle in time");
  }

  async screenshot(name) {
    const { data } = await this.devtools.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(SCREENSHOTS, `${name}.png`), Buffer.from(data, "base64"));
  }

  async clearChat() {
    await this.devtools.evaluate(`window.__demo.find({ text: 'Clear chat' }).click()`);
    await sleep(800);
  }
}

// ---------- scenes ----------

const QUESTION_BOX = { css: "textarea" };
const SEND = { text: "Send" };

async function askAndAnswer(user, recorder, question) {
  await user.type(QUESTION_BOX, question);
  await user.click(SEND);
  await sleep(1200); // keep the "working" indicator in the clip
  recorder.pause();
  await user.waitForAnswer();
  recorder.mark("answer");
  await recorder.resume();
  await sleep(2500);
}

async function dialectScene(user, recorder) {
  await recorder.start("dialect");
  await sleep(600);
  await askAndAnswer(user, recorder, "عايز أحول ميجابايتس لأخويا، أعمل إيه؟");
  await user.screenshot("chat_dialect");
  return recorder.stop();
}

async function voiceScene(user, recorder, voiceClip) {
  await user.clearChat();
  await recorder.start("voice");
  await sleep(600);
  await user.click({ label: "Upload file" });
  await user.attachFile(`[...document.querySelectorAll('input[type=file]')].find((input) => input.accept.includes('audio'))`, voiceClip);
  await sleep(1500);
  recorder.pause();
  await user.waitFor("document.body.innerText.includes('🎤')"); // the transcript is shown with the answer
  await user.waitForAnswer();
  recorder.mark("answer");
  await recorder.resume();
  await sleep(1500);
  await user.devtools.evaluate("window.__demo.scrollToBottom()"); // bring the spoken-answer player into view
  await sleep(2500);
  await user.screenshot("voice_answer");
  await user.devtools.evaluate("window.scrollTo(0, 0)");
  const clip = await recorder.stop();
  fs.copyFileSync(newestFile(APP_AUDIO_DIR), path.join(ASSETS, "voice_answer.wav"));
  return clip;
}

function newestFile(directory) {
  const files = fs.readdirSync(directory).map((name) => path.join(directory, name));
  return files.reduce((newest, file) => (fs.statSync(file).mtimeMs > fs.statSync(newest).mtimeMs ? file : newest));
}

async function uploadScene(user, recorder) {
  await user.clearChat();
  await recorder.start("upload");
  await sleep(600);
  await user.moveTo({ label: "Click to upload or drop files" });
  await user.attachFile(`[...document.querySelectorAll('input[type=file]')].find((input) => input.multiple)`, NOTICE_IMAGE);
  recorder.pause();
  await user.waitFor("document.body.innerText.includes('chunks indexed')");
  await recorder.resume();
  await sleep(1500);
  await askAndAnswer(user, recorder, "الإعلان اللي رفعته بيقول إيه عن مواعيد العمل؟");
  await user.screenshot("document_upload");
  return recorder.stop();
}

async function refusalScene(user, recorder) {
  await user.clearChat();
  await recorder.start("refusal");
  await sleep(600);
  await askAndAnswer(user, recorder, "اديني وصفة كشري");
  await user.screenshot("off_topic");
  return recorder.stop();
}

async function diagnosticsScene(user, recorder) {
  await recorder.start("diagnostics");
  await sleep(600);
  await user.click({ tab: "Diagnostics" });
  await sleep(1200);
  await user.type({ css: "textarea[placeholder^='e.g.']" }, "أسعار باقات الإنترنت");
  await user.click({ text: "Search" });
  recorder.pause();
  await user.waitFor("document.body.innerText.includes('Best vector similarity')");
  recorder.mark("answer");
  await recorder.resume();
  await sleep(3000);
  await user.screenshot("diagnostics");
  return recorder.stop();
}

const SCENES = { dialect: dialectScene, voice: voiceScene, upload: uploadScene, refusal: refusalScene, diagnostics: diagnosticsScene };

async function main(voiceClip, requestedScenes) {
  if (!voiceClip || !fs.existsSync(voiceClip)) throw new Error("Pass the path of a voice question recording");
  fs.mkdirSync(ASSETS, { recursive: true });
  fs.mkdirSync(SCREENSHOTS, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "teaser-"));
  const chrome = spawn(CHROME, [
    "--headless=new", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required",
    `--window-size=${VIEWPORT.width},${VIEWPORT.height}`, `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profile}`, "about:blank",
  ]);
  try {
    const devtools = await DevTools.connect(DEBUG_PORT);
    const user = new DemoUser(devtools);
    const recorder = new ScreenRecorder(devtools);
    await user.open();
    await user.screenshot("home");
    const clipsFile = path.join(ASSETS, "clips.json");
    const clips = fs.existsSync(clipsFile) ? JSON.parse(fs.readFileSync(clipsFile, "utf-8")) : {};
    for (const name of requestedScenes.length ? requestedScenes : Object.keys(SCENES)) {
      clips[name] = await SCENES[name](user, recorder, path.resolve(voiceClip));
      fs.writeFileSync(clipsFile, JSON.stringify(clips, null, 2));
    }
    console.log(JSON.stringify(clips, null, 2));
    devtools.close();
  } finally {
    chrome.kill();
  }
}

main(process.argv[2], process.argv.slice(3)).catch((error) => {
  console.error(error.message);
  process.exit(1);
});
