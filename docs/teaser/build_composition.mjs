// Write the teaser's root composition and one scene per live screen capture, from a single scene list.
// Usage: node docs/teaser/build_composition.mjs   (after record_demo.mjs; then render with Hyperframes)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLIPS = JSON.parse(fs.readFileSync(path.join(HERE, "assets", "clips.json"), "utf-8"));

const SPEED = 1.4; // the captures play faster than real time; model waits are already cut out
const TRIM_START = 0.4; // skip the idle cursor at the start of each capture
const TRIM_END = 1.5; // and most of the final hold
const INTRO_SECONDS = 4;
const OUTRO_SECONDS = 5;
const ANSWER_AUDIO_SECONDS = 3.6; // how much of the spoken answer plays
const CAPTURE_WIDTH = 1600; // record_demo.mjs viewport
const CAPTURE_HEIGHT = 1000;
const ZOOM = 1.45; // punch-in when the answer appears, so the Arabic text is readable

// Each scene may punch in on the region whose top-left corner is `focus` (capture pixels) once its answer appears,
// and the voice scene plays the real spoken answer from that moment.

const DEMO_SCENES = [
  { id: "dialect", step: "01", title: "Ask in Egyptian dialect", body: "Answers come from te.eg, in the customer's language, with numbered sources.", focus: { x: 64, y: 150 } },
  { id: "voice", step: "02", title: "…or just say it", body: "Whisper transcribes a real laptop-mic question; the answer is spoken back and shown as text.", speaks: true },
  { id: "upload", step: "03", title: "Upload your own documents", body: "PDF, DOCX, TXT, HTML or images. Text in images is read by the local model.", focus: { x: 64, y: 150 } },
  { id: "refusal", step: "04", title: "Knows what it doesn't know", body: "Off-topic questions get a polite refusal, never an invented answer.", focus: { x: 64, y: 150 } },
  { id: "diagnostics", step: "05", title: "Built to be inspected", body: "Health checks and retrieval-only search show why each answer was chosen.", focus: { x: 64, y: 310 } },
];

const sceneLength = (clip) => +((clip.duration - TRIM_START - TRIM_END) / SPEED).toFixed(2);

/** transform-origin (in %) that makes a ZOOM-times scale show the capture from `focus` onward. */
function zoomOrigin({ x, y }) {
  const shrink = 1 - 1 / ZOOM;
  return `${((x / shrink / CAPTURE_WIDTH) * 100).toFixed(1)}% ${((y / shrink / CAPTURE_HEIGHT) * 100).toFixed(1)}%`;
}

function demoScene({ id, step, title, body, focus, speaks }, clip, length) {
  const answerAt = +((clip.marks.answer - TRIM_START) / SPEED).toFixed(2);
  const punchIn = focus
    ? `\n    tl.fromTo("#${id}-zoom", { scale: 1, transformOrigin: "${zoomOrigin(focus)}" }, { scale: ${ZOOM}, duration: 0.7, ease: "power2.inOut" }, ${answerAt});`
    : "";
  const answerAudio = !speaks ? "" : `
    <audio id="${id}-answer-audio" src="assets/voice_answer.wav" class="clip" data-start="${answerAt}"
      data-duration="${Math.min(ANSWER_AUDIO_SECONDS, length - answerAt).toFixed(2)}" data-track-index="2" data-volume="1" data-fade-out="0.6" data-hf-media-start-basis="local"></audio>`;
  return `<template>
  <style>
    #root { position: absolute; inset: 0; font-family: Inter, sans-serif; color: #fff; }
    #${id}-caption { position: absolute; left: 200px; top: 300px; width: 360px; }
    #${id}-step { font-size: 28px; font-weight: 700; color: #f6a623; letter-spacing: 0.08em; }
    #${id}-title { margin-top: 18px; font-size: 54px; font-weight: 900; line-height: 1.08; }
    #${id}-body { margin-top: 26px; font-size: 28px; line-height: 1.45; color: #d9ccef; }
    #${id}-frame { position: absolute; left: 610px; top: 165px; width: 1200px; height: 750px; border-radius: 18px;
      overflow: hidden; box-shadow: 0 30px 80px rgba(0, 0, 0, 0.55); background: #fff; }
    #${id}-zoom { position: absolute; inset: 0; }
    #${id}-capture { position: absolute; left: 0; top: 0; width: 1200px; height: 750px; object-fit: cover; }
  </style>
  <div id="root" data-composition-id="${id}" data-width="1920" data-height="1080">
    <div id="${id}-caption">
      <div id="${id}-step">${step}</div>
      <div id="${id}-title">${title}</div>
      <div id="${id}-body">${body}</div>
    </div>
    <div id="${id}-frame">
      <div id="${id}-zoom">
        <video id="${id}-capture" src="${clip.file}" class="clip" data-start="0" data-duration="${length}" data-track-index="1"
          data-media-start="${TRIM_START}" data-playback-rate="${SPEED}" muted playsinline></video>
      </div>
    </div>${answerAudio}
  </div>
  <script>
    const tl = gsap.timeline({ paused: true });
    tl.fromTo("#${id}-step", { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.45, ease: "power3.out" }, 0.1);
    tl.fromTo("#${id}-title", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 0.2);
    tl.fromTo("#${id}-body", { opacity: 0, y: 30 }, { opacity: 1, y: 0, duration: 0.5, ease: "power3.out" }, 0.35);
    tl.fromTo("#${id}-frame", { opacity: 0, scale: 0.95 }, { opacity: 1, scale: 1, duration: 0.55, ease: "power3.out" }, 0);${punchIn}
    tl.to(["#${id}-caption", "#${id}-frame"], { opacity: 0, duration: 0.35, ease: "power2.in" }, ${(length - 0.4).toFixed(2)});
    window.__timelines["${id}"] = tl;
  </script>
</template>
`;
}

function host(id, start, length) {
  return `      <div id="${id}" data-composition-id="${id}" data-composition-src="compositions/${id}.html" data-start="${start}"
        data-duration="${length}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>`;
}

function rootComposition(hosts, total) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: 1920px; height: 1080px; overflow: hidden; background: #160b26; }
      #backdrop { position: absolute; inset: 0;
        background: radial-gradient(1200px 800px at 75% 40%, #3b1d66 0%, #22113a 55%, #160b26 100%); }
    </style>
  </head>
  <body>
    <!-- Generated by build_composition.mjs: edit the scene list there, then run it again. -->
    <div id="root" data-composition-id="main" data-start="0" data-duration="${total}" data-width="1920" data-height="1080">
      <div id="backdrop"></div>
${hosts.join("\n")}
    </div>
    <script>
      window.__timelines["main"] = gsap.timeline({ paused: true });
    </script>
  </body>
</html>
`;
}

function main() {
  const hosts = [host("intro", 0, INTRO_SECONDS)];
  let start = INTRO_SECONDS;
  for (const scene of DEMO_SCENES) {
    const clip = CLIPS[scene.id];
    const length = sceneLength(clip);
    fs.writeFileSync(path.join(HERE, "compositions", `${scene.id}.html`), demoScene(scene, clip, length));
    hosts.push(host(scene.id, +start.toFixed(2), length));
    start += length;
  }
  hosts.push(host("outro", +start.toFixed(2), OUTRO_SECONDS));
  const total = +(start + OUTRO_SECONDS).toFixed(2);
  fs.writeFileSync(path.join(HERE, "index.html"), rootComposition(hosts, total));
  console.log(`teaser: ${total} s, ${hosts.length} scenes`);
}

main();
