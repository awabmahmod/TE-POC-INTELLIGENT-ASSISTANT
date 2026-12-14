// Build docs/presentation.pptx: architecture, workflow, results and on-prem deployment of the TE assistant.
// Usage (from docs/slides):  NODE_PATH=./node_modules node build_deck.js <path to pptx skill apply_theme.js>
const path = require("node:path");
const pptxgen = require("pptxgenjs");

const OUTPUT = path.join(__dirname, "..", "presentation.pptx");
const UI_SCREENSHOT = path.join(__dirname, "assets", "ui_answer.png");

const THEME = {
  name: "TE Assistant",
  headFontFace: "Cambria",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "1F1B24", lt1: "FFFFFF", dk2: "3B1466", lt2: "F3EEF9",
    accent1: "6A2FB0", accent2: "E8A317", accent3: "23998E", accent4: "C8435A",
    accent5: "9A8AAE", accent6: "5B5566", hlink: "6A2FB0", folHlink: "5B5566",
  },
};

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333" x 7.5"
pres.title = "Telecom Egypt Intelligent Assistant";
pres.subject = "On-premises RAG + ASR proof of concept";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;
const HEX = THEME.colors;

const W = 13.333;
const MARGIN = 0.6;
const CONTENT_W = W - 2 * MARGIN;
const CONTENT_TOP = 1.55;
const TABLE_CELL_MARGIN = [0, 0.1, 0, 0.1]; // inches in pptxgenjs 4

// ---------- layouts ----------

pres.defineSlideMaster({
  title: "TITLE_DARK",
  background: { color: C.text2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: MARGIN, y: 2.3, w: 11.5, h: 1.6,
      fontSize: 44, bold: true, color: C.background1, align: "left", valign: "bottom", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: MARGIN, y: 4.1, w: 11.5, h: 1.4,
      fontSize: 20, color: C.background2, valign: "top", margin: 0 }, text: "" } },
  ],
});

pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: C.background1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: MARGIN, y: 0.4, w: CONTENT_W, h: 0.9,
      fontSize: 36, bold: true, color: C.text2, align: "left", valign: "middle", margin: 0 }, text: "" } },
    { text: { text: "Telecom Egypt Intelligent Assistant  |  On-premises POC", options: {
      x: MARGIN, y: 7.0, w: 8, h: 0.3, fontSize: 10, color: C.accent6, margin: 0 } } },
  ],
  slideNumber: { x: W - MARGIN - 0.6, y: 7.0, w: 0.6, h: 0.3, fontSize: 10, color: C.accent6, align: "right" },
});

// ---------- building blocks ----------

function text(slide, value, options) {
  slide.addText(value, { isTextBox: true, margin: 0, valign: "top", fontSize: 14, color: C.text1, ...options });
}

function card(slide, x, y, w, h, fill = C.background2, name = "card") {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, {
    x, y, w, h, rectRadius: 0.12, fill: { color: fill }, line: { color: fill }, objectName: name,
  });
}

function badge(slide, x, y, label, fill = C.accent1, size = 0.5) {
  slide.addShape(pres.shapes.OVAL, { x, y, w: size, h: size, fill: { color: fill }, line: { color: fill }, objectName: "badge" });
  text(slide, label, { x, y, w: size, h: size, fontSize: size > 0.45 ? 16 : 12, bold: true,
    color: C.background1, align: "center", valign: "middle" });
}

// Draws from (x, y) by (w, h). PowerPoint rejects negative extents, so an upward arrow is a flipped downward one.
function arrow(slide, x, y, w, h, color = C.accent5) {
  const flipV = h < 0;
  slide.addShape(pres.shapes.LINE, {
    x, y: flipV ? y + h : y, w, h: Math.abs(h), flipV,
    line: { color, width: 2, endArrowType: "triangle" }, objectName: "arrow",
  });
}

function box(slide, x, y, w, h, title, subtitle, fill = C.background2, titleColor = C.text2) {
  card(slide, x, y, w, h, fill, title);
  text(slide, [
    { text: title, options: { bold: true, fontSize: 15, color: titleColor, breakLine: true } },
    { text: subtitle, options: { fontSize: 12, color: titleColor === C.text2 ? C.accent6 : titleColor } },
  ], { x: x + 0.15, y, w: w - 0.3, h, valign: "middle", align: "center" });
}

function contentSlide(title, section) {
  const slide = pres.addSlide({ masterName: "CONTENT", sectionTitle: section });
  slide.addText(title, { placeholder: "title" });
  return slide;
}

// ---------- slides ----------

function titleSlide() {
  pres.addSection({ title: "Introduction" });
  const slide = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: "Introduction" });
  slide.addText("Telecom Egypt Intelligent Assistant", { placeholder: "title" });
  slide.addText([
    { text: "Voice and text answers from te.eg in Arabic, Egyptian dialect and English", options: { breakLine: true } },
    { text: "On-premises proof of concept  ·  December 2026", options: { fontSize: 16, color: C.accent2 } },
  ], { placeholder: "body" });
  slide.addNotes("Goal of the POC: an assistant that answers customer questions from te.eg, by voice or text, in Arabic, Egyptian dialect and English, with citations, running entirely on premises. I'll cover results, architecture, the knowledge pipeline, retrieval, voice, evaluation, the problems I found and fixed, and how this deploys on premises, then a live demo.");
}

function resultsSlide() {
  const slide = contentSlide("Everything runs locally on one laptop", "Introduction");
  const stats = [
    ["17/17", "right te.eg page in the top 5 sources", "plus 5/5 real-mic recordings"],
    ["2/2", "off-topic questions refused", "no invented answers"],
    ["17/17", "answers cite their source", "numbered [n] links to te.eg"],
    ["~7 s", "spoken question to spoken answer", "measured on the RTX 5050"],
  ];
  const gap = 0.3;
  const cardW = (CONTENT_W - 3 * gap) / 4;
  stats.forEach(([value, label, detail], i) => {
    const x = MARGIN + i * (cardW + gap);
    card(slide, x, CONTENT_TOP + 0.3, cardW, 3.2);
    text(slide, value, { x: x + 0.25, y: CONTENT_TOP + 0.6, w: cardW - 0.5, h: 1.1, fontSize: 48, bold: true,
      color: i === 3 ? C.accent2 : C.accent1, fontFace: THEME.headFontFace });
    text(slide, label, { x: x + 0.25, y: CONTENT_TOP + 1.8, w: cardW - 0.5, h: 0.8, fontSize: 16, bold: true, color: C.text2 });
    text(slide, detail, { x: x + 0.25, y: CONTENT_TOP + 2.65, w: cardW - 0.5, h: 0.6, fontSize: 13, color: C.accent6 });
  });
  text(slide, [
    { text: "Hardware: ", options: { bold: true, color: C.text2 } },
    { text: "laptop with RTX 5050 (8 GB VRAM) and 24 GB RAM.   " },
    { text: "External APIs in the answer path: ", options: { bold: true, color: C.text2 } },
    { text: "none." },
  ], { x: MARGIN, y: 5.55, w: CONTENT_W, h: 0.5, fontSize: 16, color: C.accent6 });
  slide.addNotes("Headline numbers from eval/run_eval.py on 19 questions written from real te.eg pages (11 English, 2 MSA, 4 Egyptian dialect, 2 off-topic) and 5 real laptop-mic recordings in dialect. The glossary that lifted these to 17/17 and 5/5 was written for the misses it fixes, and the test set is small, so read these as a POC signal, not production accuracy. The 7 seconds is one measured warm voice turn on Qwen3.5-4B: ASR 0.8 s, retrieval 0.04 s, generation 3.7 s, TTS 2.9 s.");
}

function requirementsSlide() {
  const slide = contentSlide("Every requirement in the brief is covered", "Introduction");
  const items = [
    ["Answer from te.eg", "793 pages crawled from the sitemap, cleaned and indexed"],
    ["Arabic, dialect, English", "Multilingual bge-m3 embeddings plus Arabic spelling normalization"],
    ["Voice or text, detected", "Mic input switches to voice mode; Whisper identifies the language"],
    ["Spoken answers", "Piper TTS in Arabic and English; the text is always shown"],
    ["Document upload", "PDF, DOCX, TXT, HTML and images (read by a vision model)"],
    ["Grounded and cited", "Numbered sources, [n] citations, refusal when out of scope"],
    ["Chat history", "Gradio chat; follow-ups like \"how do I activate it?\" work"],
    ["Audio playback", "Spoken answer plays automatically in the chat page"],
  ];
  const cols = 4;
  const gap = 0.3;
  const cardW = (CONTENT_W - (cols - 1) * gap) / cols;
  const cardH = 2.3;
  items.forEach(([title, detail], i) => {
    const x = MARGIN + (i % cols) * (cardW + gap);
    const y = CONTENT_TOP + 0.1 + Math.floor(i / cols) * (cardH + gap);
    card(slide, x, y, cardW, cardH);
    badge(slide, x + 0.25, y + 0.25, String(i + 1));
    text(slide, title, { x: x + 0.25, y: y + 0.9, w: cardW - 0.5, h: 0.45, fontSize: 16, bold: true, color: C.text2 });
    text(slide, detail, { x: x + 0.25, y: y + 1.35, w: cardW - 0.5, h: 0.85, fontSize: 14, color: C.accent6 });
  });
  slide.addNotes("Mapping of the brief's requirement list to what is implemented. Input mode detection is by channel: a recording means voice mode, which adds speech-to-text before and text-to-speech after the same RAG pipeline.");
}

function architectureSlide() {
  pres.addSection({ title: "Architecture" });
  const slide = contentSlide("One pipeline serves both voice and text", "Architecture");
  const boxW = 2.0;
  const boxH = 1.0;
  const gap = (CONTENT_W - 5 * boxW) / 4;
  const col = (i) => MARGIN + i * (boxW + gap);
  const row = (j) => CONTENT_TOP + 0.25 + j * 1.9;
  const mid = (j) => row(j) + boxH / 2;
  const center = (i) => col(i) + boxW / 2;
  const rightArrow = (i, j) => arrow(slide, col(i) + boxW, mid(j), gap, 0);
  const strong = [C.accent1, C.background1];

  box(slide, col(0), row(0), boxW, boxH, "Voice", "microphone / audio file");
  box(slide, col(0), row(1), boxW, boxH, "Text", "typed question");
  box(slide, col(1), row(0), boxW, boxH, "Speech to text", "Whisper turbo + VAD", ...strong);
  box(slide, col(1), row(1), boxW, boxH, "Question", "+ detected language");
  box(slide, col(2), row(1), boxW, boxH, "Hybrid retrieval", "vectors + BM25, fused", ...strong);
  box(slide, col(2), row(2), boxW, boxH, "Knowledge", "te.eg index + uploads");
  box(slide, col(3), row(1), boxW, boxH, "Grounded LLM", "Qwen3.5 4B, cites [n]", ...strong);
  box(slide, col(3), row(0), boxW, boxH, "Text to speech", "Piper AR / EN", C.accent2, C.text1);
  box(slide, col(4), row(0), boxW, boxH, "Audio player", "voice mode only");
  box(slide, col(4), row(1), boxW, boxH, "Chat", "text + sources");

  rightArrow(0, 0);
  rightArrow(0, 1);
  arrow(slide, center(1), row(0) + boxH, 0, row(1) - row(0) - boxH);
  rightArrow(1, 1);
  arrow(slide, center(2), row(2), 0, -(row(2) - row(1) - boxH));
  rightArrow(2, 1);
  arrow(slide, center(3), row(1), 0, -(row(1) - row(0) - boxH));
  rightArrow(3, 0);
  rightArrow(3, 1);
  text(slide, "Best match below the cutoff → greeting or polite refusal, no sources", {
    x: col(3), y: row(2), w: 2 * boxW + gap, h: boxH, fontSize: 14, italic: true, color: C.accent4, valign: "middle" });
  slide.addNotes("Voice and text share one pipeline; voice only adds speech-to-text in front and text-to-speech after. Retrieval searches the te.eg index and the session's uploaded files together. If the best match is below the similarity threshold, the LLM gets no sources at all: it greets back if the message is small talk ('hi', 'ازيك'), otherwise it declines politely and points to 111 or te.eg, so it cannot invent an answer. Each box is a small class behind a Protocol interface, so any model can be swapped, for example a hosted model for benchmarking.");
}

function modelsSlide() {
  const slide = contentSlide("Local models sized to fit an 8 GB GPU", "Architecture");
  const head = (value) => ({ text: value, options: { bold: true, color: C.background1, fill: { color: C.text2 } } });
  const rows = [
    [head("Stage"), head("Model"), head("Runs on"), head("Size"), head("Why this one")],
    ["Speech to text", "faster-whisper large-v3-turbo (int8)", "GPU", "1.6 GB", "Strong on Arabic and dialect; VAD trims noise"],
    ["Embeddings", "bge-m3", "Ollama", "1.2 GB", "Multilingual; dialect, MSA and English align"],
    ["Answers", "Qwen3.5-4B (4-bit), thinking off", "Ollama, GPU", "3.4 GB", "Newest small Qwen; leaves GPU room for Whisper"],
    ["Image text", "Qwen3.5-4B (same model)", "Ollama, GPU", "none extra", "Read an Arabic notice word for word"],
    ["Text to speech", "Piper kareem (AR), lessac (EN)", "CPU (ONNX)", "0.12 GB", "Fast, offline, adds Arabic diacritics"],
    ["Search index", "ChromaDB + BM25", "CPU, disk", "< 0.1 GB", "No database server; persists locally"],
  ];
  slide.addTable(rows, {
    x: MARGIN, y: CONTENT_TOP + 0.1, w: CONTENT_W, colW: [1.9, 3.4, 1.5, 1.1, 4.233],
    fontSize: 14, color: C.text1, border: { type: "solid", pt: 0.75, color: C.background2 },
    fill: { color: C.background1 }, rowH: 0.55, valign: "middle", margin: TABLE_CELL_MARGIN,
  });
  text(slide, "No PyTorch anywhere: CTranslate2, ONNX Runtime and Ollama keep the install small and start fast.", {
    x: MARGIN, y: 5.85, w: CONTENT_W, h: 0.5, fontSize: 15, italic: true, color: C.accent1 });
  slide.addNotes("Every component is free and runs offline. Ollama loads and unloads models on demand, so Whisper int8 and the 4-bit Qwen3.5-4B coexist on 8 GB. Qwen3.5 replaced two models: Qwen2.5-7B for answers and Qwen2.5-VL-3B for images, which misspelled a word that Qwen3.5 read correctly. Whisper large-v3 was tested and rejected: no better than turbo on our clips and about 1 GB more memory. On a server, the same interfaces would point at a larger Arabic-capable model served with vLLM.");
}

function knowledgeSlide() {
  pres.addSection({ title: "Pipeline" });
  const slide = contentSlide("Building the knowledge base from te.eg", "Pipeline");
  const steps = [
    ["797", "URLs", "te.eg sitemap, Arabic and English"],
    ["793", "pages", "main text extracted with trafilatura"],
    ["752", "pages", "after removing repeated menu lines"],
    ["2,354", "chunks", "~800 chars, 150 overlap, title on each"],
    ["100 s", "to index", "bge-m3 vectors + BM25 keywords"],
  ];
  const gap = 0.35;
  const stepW = (CONTENT_W - 4 * gap) / 5;
  steps.forEach(([value, unit, detail], i) => {
    const x = MARGIN + i * (stepW + gap);
    const y = CONTENT_TOP + 0.2;
    card(slide, x, y, stepW, 2.4);
    text(slide, value, { x: x + 0.2, y: y + 0.3, w: stepW - 0.4, h: 0.8, fontSize: 36, bold: true,
      color: C.accent1, fontFace: THEME.headFontFace });
    text(slide, unit, { x: x + 0.2, y: y + 1.05, w: stepW - 0.4, h: 0.35, fontSize: 15, bold: true, color: C.text2 });
    text(slide, detail, { x: x + 0.2, y: y + 1.45, w: stepW - 0.4, h: 0.85, fontSize: 13, color: C.accent6 });
    if (i < steps.length - 1) arrow(slide, x + stepW + 0.03, y + 1.2, gap - 0.06, 0);
  });
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: MARGIN, y: 4.55, w: CONTENT_W, h: 1.35, rectRadius: 0.12,
    fill: { color: C.background1 }, line: { color: C.accent5, width: 1 }, objectName: "finding" });
  badge(slide, MARGIN + 0.3, 4.97, "!", C.accent2);
  text(slide, [
    { text: "Finding: ", options: { bold: true, color: C.text2 } },
    { text: "31 pages leaked the site menu into their text, so menu words would match every question. " },
    { text: "Real content is page-specific and menus repeat, so lines found on more than 3% of pages are dropped. " },
    { text: "The cleaned index went from 3,453 to 2,354 chunks.", options: { bold: true } },
  ], { x: MARGIN + 1.05, y: 4.7, w: CONTENT_W - 1.4, h: 1.05, valign: "middle", fontSize: 15, color: C.text1 });
  slide.addNotes("te.eg is server-rendered, so no headless browser is needed: the sitemap plus requests plus trafilatura gives clean text. Four URLs returned 404. Chunks keep whole lines, overlap by about 150 characters, and start with the page title so a fragment like '140 GB, 28 days' still says which package it belongs to. Re-indexing takes about 100 seconds; a nightly recrawl keeps it fresh.");
}

function retrievalSlide() {
  const slide = contentSlide("Hybrid search matches meaning and exact names", "Pipeline");
  const colW = 3.7;
  card(slide, MARGIN, CONTENT_TOP + 0.1, colW, 1.6);
  text(slide, [
    { text: "Vectors (meaning)", options: { bold: true, fontSize: 17, color: C.text2, breakLine: true } },
    { text: "bge-m3 places dialect, MSA and English with the same meaning close together.", options: { fontSize: 14, color: C.accent6 } },
  ], { x: MARGIN + 0.25, y: CONTENT_TOP + 0.3, w: colW - 0.5, h: 1.3 });
  card(slide, MARGIN, CONTENT_TOP + 2.0, colW, 1.6);
  text(slide, [
    { text: "BM25 (exact words)", options: { bold: true, fontSize: 17, color: C.text2, breakLine: true } },
    { text: "Catches product names and numbers like \"Nitro 105\" after Arabic spelling normalization (أ/إ→ا, ة→ه).", options: { fontSize: 14, color: C.accent6 } },
  ], { x: MARGIN + 0.25, y: CONTENT_TOP + 2.2, w: colW - 0.5, h: 1.3 });
  card(slide, MARGIN, CONTENT_TOP + 3.9, colW, 0.9, C.text2);
  text(slide, [
    { text: "Reciprocal Rank Fusion", options: { breakLine: true } },
    { text: "score = Σ 1 / (60 + rank)", options: { bold: false } },
  ], { x: MARGIN + 0.2, y: CONTENT_TOP + 3.9, w: colW - 0.4, h: 0.9,
    fontSize: 14, bold: true, color: C.background1, valign: "middle", align: "center" });

  const tableX = MARGIN + colW + 0.5;
  const labels = ["Dialect: عايز أعرف أسعار باقات النت", "MSA: ما هي أسعار باقات الإنترنت؟", "English: internet package prices?", "Off-topic: اديني وصفة كشري"];
  const short = ["Dialect", "MSA", "English", "Off-topic"];
  const values = [[1.0, 0.83, 0.73, 0.35], [0.83, 1.0, 0.88, 0.26], [0.73, 0.88, 1.0, 0.27], [0.35, 0.26, 0.27, 1.0]];
  const shade = (v) => (v >= 0.99 ? HEX.lt2 : v >= 0.7 ? HEX.accent1 : HEX.lt1);
  const ink = (v) => (v >= 0.7 && v < 0.99 ? HEX.lt1 : HEX.dk1);
  const header = [{ text: "Cosine similarity (bge-m3)", options: { bold: true, color: C.text2, align: "left" } }]
    .concat(short.map((s) => ({ text: s, options: { bold: true, color: C.text2 } })));
  const rows = [header].concat(values.map((row, i) => [{ text: labels[i], options: { align: "left", color: C.text1 } }]
    .concat(row.map((v) => ({ text: v.toFixed(2), options: { fill: { color: shade(v) }, color: ink(v), bold: v >= 0.7 && v < 0.99 } })))));
  slide.addTable(rows, { x: tableX, y: CONTENT_TOP + 0.1, w: CONTENT_W - colW - 0.5, colW: [3.9, 1.0, 1.0, 1.0, 1.033],
    fontSize: 14, align: "center", valign: "middle", rowH: 0.62, border: { type: "solid", pt: 0.75, color: HEX.lt2 }, margin: TABLE_CELL_MARGIN });
  text(slide, "The dialect question sits at 0.83 from MSA and 0.73 from English, while the off-topic question stays at 0.35 or below. That gap is what lets one index serve all three ways of asking.", {
    x: tableX, y: CONTENT_TOP + 3.55, w: CONTENT_W - colW - 0.5, h: 1.2, fontSize: 15, color: C.accent6 });
  slide.addNotes("Two rankers with opposite strengths. Vectors handle paraphrase and dialect but can blur exact names and numbers; BM25 is the reverse. RRF merges them using ranks only, because their scores are on different scales. The table is measured output from the notebook. Vector hits from te.eg and from uploaded files are merged into one list by similarity, so a small upload store cannot jump ahead of relevant te.eg pages.");
}

function thresholdSlide(evalData) {
  const slide = contentSlide("A calibrated cutoff keeps answers in scope", "Pipeline");
  const sorted = evalData.map(([style, inScope, sim]) => ({ style, inScope, sim })).sort((a, b) => b.sim - a.sim);
  const labels = sorted.map((q, i) => `${i + 1}`);
  const chartData = [
    { name: "On-topic question", labels, values: sorted.map((q) => (q.inScope ? q.sim : 0)) },
    { name: "Off-topic question", labels, values: sorted.map((q) => (q.inScope ? 0 : q.sim)) },
  ];
  const thresholdLine = [{ name: "Cutoff 0.50", labels, values: labels.map(() => 0.5) }];
  slide.addChart([
    { type: pres.charts.BAR, data: chartData, options: { barGrouping: "stacked", chartColors: [HEX.accent1, HEX.accent4], barGapWidthPct: 40 } },
    { type: pres.charts.LINE, data: thresholdLine, options: { chartColors: [HEX.accent2], lineSize: 3, lineDataSymbol: "none" } },
  ], {
    x: MARGIN, y: CONTENT_TOP, w: 7.9, h: 5.0,
    showTitle: true, title: "Best similarity per evaluation question (sorted)", titleFontSize: 14, titleColor: HEX.dk2, titleFontFace: "+mn-lt",
    showLegend: true, legendPos: "b", legendFontSize: 12, legendFontFace: "+mn-lt", legendColor: HEX.accent6,
    valAxisMinVal: 0, valAxisMaxVal: 0.8, valAxisMajorUnit: 0.2, valAxisLabelFormatCode: "0.0",
    valAxisLabelColor: HEX.accent6, catAxisLabelColor: HEX.accent6, valAxisLabelFontSize: 12, catAxisLabelFontSize: 11,
    valAxisLabelFontFace: "+mn-lt", catAxisLabelFontFace: "+mn-lt",
    valGridLine: { color: "E6E1EE", size: 0.75 }, catGridLine: { style: "none" },
    catAxisTitle: "Question", showCatAxisTitle: true, catAxisTitleFontSize: 12, catAxisTitleColor: HEX.accent6,
  });
  const x = MARGIN + 8.3;
  const w = CONTENT_W - 8.3;
  const facts = [
    ["≥ 0.615", "every on-topic question (median 0.70)", C.accent1],
    ["≤ 0.453", "both off-topic questions", C.accent4],
    ["0.50", "cutoff: below it the assistant greets or declines, with no sources", C.accent2],
  ];
  facts.forEach(([value, label, color], i) => {
    const y = CONTENT_TOP + 0.1 + i * 1.65;
    card(slide, x, y, w, 1.4);
    text(slide, value, { x: x + 0.25, y: y + 0.15, w: w - 0.5, h: 0.6, fontSize: 28, bold: true, color, fontFace: THEME.headFontFace });
    text(slide, label, { x: x + 0.25, y: y + 0.75, w: w - 0.5, h: 0.6, fontSize: 14, color: C.accent6 });
  });
  slide.addNotes("Calibration from the evaluation run. The first cutoff, 0.40, refused nothing. I set 0.50 rather than the midpoint 0.53 because a valid MSA paraphrase ('كيف أقترض رصيد؟') scored 0.54 in testing. With only 19 questions this is a starting point; a larger set of real customer questions should re-tune it.");
}

function voiceSlide() {
  pres.addSection({ title: "Voice" });
  const slide = contentSlide("Whisper understands dialect even through noise", "Voice");
  const leftW = 4.6;
  card(slide, MARGIN, CONTENT_TOP + 0.1, leftW, 3.75);
  text(slide, "Speech-to-text settings", { x: MARGIN + 0.3, y: CONTENT_TOP + 0.3, w: leftW - 0.6, h: 0.4, fontSize: 17, bold: true, color: C.text2 });
  text(slide, [
    { text: "Voice activity detection drops silence and noise-only audio", options: { bullet: true, breakLine: true } },
    { text: "Telecom vocabulary prompt (WE, باقة, فاتورة…) biases spelling", options: { bullet: true, breakLine: true } },
    { text: "Language ID compares only Arabic and English, then forces the winner, so Arabic speech gets an Arabic answer", options: { bullet: true, breakLine: true } },
    { text: "Piper speaks the answer with citations and links removed", options: { bullet: true } },
  ], { x: MARGIN + 0.3, y: CONTENT_TOP + 0.85, w: leftW - 0.6, h: 3.4, fontSize: 15, color: C.text1, paraSpaceAfter: 10 });

  const rightX = MARGIN + leftW + 0.4;
  const rightW = CONTENT_W - leftW - 0.4;
  const rows = [
    [{ text: "Test clip (dialect)", options: { bold: true, color: C.background1, fill: { color: C.text2 } } },
     { text: "Whisper transcript", options: { bold: true, color: C.background1, fill: { color: C.text2 } } }],
    ["Clean", "عايز أعرف إزاي أحول رصيد لرقم تاني"],
    ["White noise, 10 dB SNR", "عايز أعرف إزاي أحول رصيد لرقم ثاني"],
  ];
  slide.addTable(rows, { x: rightX, y: CONTENT_TOP + 0.1, w: rightW, colW: [2.6, rightW - 2.6], fontSize: 15,
    rowH: 0.55, valign: "middle", border: { type: "solid", pt: 0.75, color: HEX.lt2 }, margin: TABLE_CELL_MARGIN });
  text(slide, "Only one word differs, and only in spelling: dialect vs MSA.", { x: rightX, y: CONTENT_TOP + 1.85, w: rightW, h: 0.4, fontSize: 13, italic: true, color: C.accent6 });

  const stages = [["Speech to text", 0.79], ["Retrieval", 0.04], ["Answer (LLM)", 3.66], ["Text to speech", 2.93]];
  slide.addChart(pres.charts.BAR, stages.map(([name, value]) => ({ name: `${name} ${value.toFixed(2)} s`, labels: ["Voice turn"], values: [value] })), {
    x: rightX, y: CONTENT_TOP + 2.4, w: rightW, h: 2.1, barDir: "bar", barGrouping: "stacked",
    chartColors: [HEX.accent1, HEX.accent5, HEX.dk2, HEX.accent2],
    showTitle: true, title: "Seconds per stage, one measured voice turn (7.4 s total)", titleFontSize: 13, titleColor: HEX.dk2, titleFontFace: "+mn-lt",
    showLegend: true, legendPos: "b", legendFontSize: 11, legendFontFace: "+mn-lt", legendColor: HEX.accent6,
    valAxisHidden: true, catAxisHidden: true, valGridLine: { style: "none" }, catGridLine: { style: "none" },
  });
  slide.addNotes("The noisy clip is reproducible: a dialect question synthesized with Piper, plus white noise at 10 dB SNR, in the notebook. A real deployment should be re-tested on recorded customer calls. Latency is from one turn in the UI on the laptop GPU; retrieval is about 30 ms, so the LLM and the speech models dominate.");
}

function demoSlide() {
  pres.addSection({ title: "Demo" });
  const slide = contentSlide("Demo: a dialect question, answered with its source", "Demo");
  const imgW = 7.6;
  const imgH = imgW * (715 / 1245);
  slide.addShape(pres.shapes.RECTANGLE, { x: MARGIN, y: CONTENT_TOP, w: imgW, h: imgH, fill: { color: C.background1 },
    line: { color: C.accent5, width: 1 }, shadow: { type: "outer", color: "000000", opacity: 0.18, blur: 8, offset: 3, angle: 90 }, objectName: "screenshot frame" });
  slide.addImage({ path: UI_SCREENSHOT, x: MARGIN, y: CONTENT_TOP, w: imgW, h: imgH, altText: "Assistant chat answering an Egyptian-dialect question about transferring megabytes, citing the te.eg 7aweli Net page" });
  const x = MARGIN + imgW + 0.45;
  const w = CONTENT_W - imgW - 0.45;
  const callouts = [
    ["Asked in dialect", "\"عايز أحول ميجابايتس لأخويا، أعمل إيه؟\""],
    ["Answered from te.eg", "Code *552#, NITRO subscribers only, 100 to 500 MB"],
    ["Cited", "[1] links to the 7aweli Net page on te.eg"],
    ["Diagnostics tab", "Health checks, retrieval-only search, latency per stage"],
  ];
  callouts.forEach(([title, detail], i) => {
    const y = CONTENT_TOP + i * 1.12;
    badge(slide, x, y + 0.05, String(i + 1), i === 3 ? C.accent2 : C.accent1, 0.42);
    text(slide, [
      { text: title, options: { bold: true, fontSize: 15, color: C.text2, breakLine: true } },
      { text: detail, options: { fontSize: 13, color: C.accent6 } },
    ], { x: x + 0.6, y, w: w - 0.6, h: 1.0 });
  });
  text(slide, [
    { text: "Run it:  ", options: { bold: true, color: C.text2 } },
    { text: "uv run python app.py", options: { fontFace: "Courier New", color: C.accent1 } },
    { text: "  then open  " },
    { text: "http://127.0.0.1:7860", options: { fontFace: "Courier New", color: C.accent1 } },
  ], { x: MARGIN, y: 6.4, w: CONTENT_W, h: 0.35, fontSize: 14, color: C.accent6 });
  slide.addNotes("Live demo order: 1) English text question, 2) the dialect question shown here, 3) a follow-up ('and how do I activate it?'), 4) record a voice question and play the spoken answer, 5) upload a document and ask about it, 6) an off-topic question to show the refusal, 7) the Diagnostics tab's retrieval-only search. The screenshot is the real app answering this question.");
}

function evaluationSlide() {
  pres.addSection({ title: "Results" });
  const slide = contentSlide("Evaluation: strong retrieval, and the gaps it shows", "Results");
  const head = (value) => ({ text: value, options: { bold: true, color: C.background1, fill: { color: C.text2 } } });
  const rows = [
    [head("Check (19 questions, 5 recordings)"), head("Result")],
    ["Right page in top 5: English", "11 / 11"],
    ["Right page in top 5: MSA", "2 / 2"],
    ["Right page in top 5: Egyptian dialect", "4 / 4"],
    ["Real-mic recordings: page found / heard as Arabic", "5 / 5  ·  5 / 5"],
    ["Off-topic refused / on-topic answered", "2 / 2  ·  17 / 17"],
    ["Answers citing a source", "17 / 17"],
  ];
  slide.addTable(rows, { x: MARGIN, y: CONTENT_TOP + 0.1, w: 6.0, colW: [4.0, 2.0], fontSize: 15, rowH: 0.5,
    valign: "middle", border: { type: "solid", pt: 0.75, color: HEX.lt2 }, margin: TABLE_CELL_MARGIN });
  text(slide, "Measured with eval/run_eval.py; an optional Claude Haiku judge grades answers for benchmarking only.", {
    x: MARGIN, y: CONTENT_TOP + 3.75, w: 6.0, h: 0.7, fontSize: 13, italic: true, color: C.accent6 });

  const x = MARGIN + 6.5;
  const w = CONTENT_W - 6.5;
  card(slide, x, CONTENT_TOP + 0.1, w, 3.75);
  text(slide, "What went wrong", { x: x + 0.3, y: CONTENT_TOP + 0.3, w: w - 0.6, h: 0.45, fontSize: 18, bold: true, color: C.accent4 });
  text(slide, [
    { text: "Misheard: ", options: { bold: true, bullet: true } },
    { text: "a real \"استلف رصيد\" came out as \"ستلف رصيد الزي\"; Salefny is still found, but the answer hedges", options: { breakLine: true } },
    { text: "Wrong line cited: ", options: { bold: true, bullet: true } },
    { text: "\"book a technician on MyWE\" came from the new-landline page", options: { breakLine: true } },
    { text: "Laptop memory: ", options: { bold: true, bullet: true } },
    { text: "with browsers and Docker open, 24 GB RAM ran out and voice turns failed", options: { breakLine: true } },
    { text: "Small test set: ", options: { bold: true, bullet: true } },
    { text: "24 checks are a signal, not a guarantee" },
  ], { x: x + 0.3, y: CONTENT_TOP + 0.9, w: w - 0.6, h: 3.6, fontSize: 14, color: C.text1, paraSpaceAfter: 8 });
  slide.addNotes("I'm reporting the failures as well as the scores. Whisper's mean character error rate on the 5 real recordings is 0.13; the worst clip dropped letters from استلف, and the answer then said it knew no service called 'تلف رصيد' before offering Salefny. A Whisper vocabulary hint fixed that clip but broke 'باقة' in another, so I kept the hint unchanged. The technician answer has the right numbers (111, 01555000111) but also borrowed a line about ordering a new landline. Earlier, Qwen3.5 said 'Wi-Fi Calling is not free' when only the calls are billed. Voice turns failed with out-of-memory errors while other heavy apps were open; on a dedicated server this disappears. The fixes I'd try next are on the roadmap slide: a reranker, a stronger Arabic model on a server GPU, and a larger set of real customer questions.");
}

function fixesSlide() {
  const slide = contentSlide("Four problems found by testing, and their fixes", "Results");
  const items = [
    ["Menu text in every page", "Drop lines repeated on more than 3% of pages", "Index cut from 3,453 to 2,354 clean chunks"],
    ["A one-chunk upload outranked te.eg", "Merge vector hits from all stores by similarity; drop those under 0.50", "Uploads appear only when relevant; covered by a unit test"],
    ["Follow-ups lost the topic", "Search uses the previous question plus the follow-up, not an LLM rewrite", "Correct topic on every test turn and one LLM call fewer"],
    ["Customers' words are not te.eg's", "A 4-entry glossary adds te.eg's words to the search, e.g. electronics → devices", "Real-mic page hits 1/5 → 5/5; text 16/17 → 17/17"],
  ];
  const gap = 0.35;
  const cardW = (CONTENT_W - (items.length - 1) * gap) / items.length;
  items.forEach(([problem, fix, result], i) => {
    const x = MARGIN + i * (cardW + gap);
    const y = CONTENT_TOP + 0.1;
    card(slide, x, y, cardW, 4.2);
    badge(slide, x + 0.3, y + 0.3, String(i + 1), C.accent4);
    text(slide, problem, { x: x + 0.3, y: y + 0.95, w: cardW - 0.6, h: 0.8, fontSize: 17, bold: true, color: C.text2 });
    text(slide, [
      { text: "Fix", options: { bold: true, color: C.accent1, breakLine: true } },
      { text: fix, options: { color: C.text1 } },
    ], { x: x + 0.3, y: y + 1.8, w: cardW - 0.6, h: 1.2, fontSize: 14 });
    text(slide, [
      { text: "Result", options: { bold: true, color: C.accent3, breakLine: true } },
      { text: result, options: { color: C.text1 } },
    ], { x: x + 0.3, y: y + 3.05, w: cardW - 0.6, h: 1.0, fontSize: 14 });
  });
  slide.addNotes("These came from running the system, not from the design. (1) Spotted by sampling chunks after the first crawl. (2) The retrieval-only view showed an uploaded contract ranked second for 'أسعار باقات الإنترنت': per-store ranking gave the tiny store a rank-1 hit. (3) I first tried an LLM rewrite of follow-ups; the 7B model I used first changed 'What is the Call Filter service?' into a different question. Concatenating the previous question was simpler, cheaper and correct on every turn I tested. (4) Real-mic recordings asked for 'الإلكترونيات' and 'استلف'; te.eg says 'أجهزة' and 'سلفني'. Each glossary target is taken from te.eg page titles, and only the search query is expanded, so the model still answers the customer's own words.");
}

function deploymentSlide() {
  pres.addSection({ title: "Deployment" });
  const slide = contentSlide("On-premises deployment: no data leaves the site", "Deployment");
  const top = CONTENT_TOP + 0.2;
  box(slide, MARGIN, top + 1.2, 2.2, 1.1, "Agents / customers", "browser, HTTPS");
  arrow(slide, MARGIN + 2.2, top + 1.75, 0.55, 0);
  box(slide, 3.4, top + 0.9, 2.7, 1.7, "App container", "Gradio UI + pipeline (stateless, scale out)", C.accent1, C.background1);
  arrow(slide, 6.1, top + 1.2, 0.6, 0);
  arrow(slide, 6.1, top + 2.3, 0.6, 0);
  box(slide, 6.75, top + 0.5, 2.9, 1.1, "LLM + embeddings GPU", "vLLM or Ollama");
  box(slide, 6.75, top + 1.95, 2.9, 1.1, "Speech GPU worker", "Whisper + Piper");
  arrow(slide, 4.75, top + 2.6, 0, 0.7);
  box(slide, 3.4, top + 3.3, 2.7, 1.1, "Vector store volume", "Chroma or pgvector");
  box(slide, MARGIN, top + 3.3, 2.2, 1.1, "Nightly recrawl", "te.eg → index");
  arrow(slide, MARGIN + 2.2, top + 3.85, 0.55, 0);
  box(slide, 6.75, top + 3.3, 2.9, 1.1, "Internal model registry", "air-gapped installs");

  const x = 10.05;
  const w = W - MARGIN - x;
  card(slide, x, top, w, 4.4);
  text(slide, "Sizing path", { x: x + 0.25, y: top + 0.2, w: w - 0.5, h: 0.4, fontSize: 17, bold: true, color: C.text2 });
  text(slide, [
    { text: "POC", options: { bold: true, color: C.accent1, breakLine: true } },
    { text: "1 laptop, 8 GB GPU (this demo)", options: { breakLine: true } },
    { text: " ", options: { fontSize: 6, breakLine: true } },
    { text: "Pilot", options: { bold: true, color: C.accent1, breakLine: true } },
    { text: "1 server, one 24 to 48 GB GPU, larger Arabic model on vLLM", options: { breakLine: true } },
    { text: " ", options: { fontSize: 6, breakLine: true } },
    { text: "Production", options: { bold: true, color: C.accent1, breakLine: true } },
    { text: "Separate LLM and speech GPU pools, sized from measured load" },
  ], { x: x + 0.25, y: top + 0.75, w: w - 0.5, h: 3.5, fontSize: 14, color: C.text1 });
  text(slide, "Packaged as Docker Compose; the only outbound traffic is the te.eg recrawl.", { x: MARGIN, y: 6.45, w: 9.2, h: 0.35, fontSize: 14, italic: true, color: C.accent6 });
  slide.addNotes("All inference is local, so customer audio and text never leave Telecom Egypt's network. The app is stateless and scales horizontally; GPU work is split so speech and LLM capacity can grow independently. Models are pulled once into an internal registry for air-gapped sites. I haven't load-tested, so the production sizing should come from a measured pilot rather than from guesses.");
}

function nextStepsSlide() {
  const slide = contentSlide("Next steps to production quality", "Deployment");
  const columns = [
    ["Accuracy", C.accent1, ["Add a multilingual reranker (bge-reranker-v2-m3) for dialect misses", "Try a larger Arabic-strong LLM on a server GPU", "Build a 100+ question set from real customer queries"]],
    ["Voice", C.accent2, ["Test on recorded calls with real background noise", "Evaluate an Egyptian-dialect TTS voice", "Stream the answer so speech starts sooner"]],
    ["Operations", C.accent3, ["Nightly recrawl with change detection", "Hand-off to a human agent when out of scope", "Logging and feedback buttons to grow the test set"]],
  ];
  const gap = 0.35;
  const colW = (CONTENT_W - 2 * gap) / 3;
  columns.forEach(([title, color, items], i) => {
    const x = MARGIN + i * (colW + gap);
    const y = CONTENT_TOP + 0.1;
    card(slide, x, y, colW, 3.9);
    badge(slide, x + 0.3, y + 0.3, String(i + 1), color);
    text(slide, title, { x: x + 0.95, y: y + 0.33, w: colW - 1.2, h: 0.45, fontSize: 19, bold: true, color: C.text2, valign: "middle" });
    text(slide, items.map((item, j) => ({ text: item, options: { bullet: true, breakLine: j < items.length - 1 } })),
      { x: x + 0.3, y: y + 1.1, w: colW - 0.6, h: 2.6, fontSize: 15, color: C.text1, paraSpaceAfter: 12 });
  });
  slide.addNotes("Each item targets a gap from the evaluation slide. The reranker and larger model address the dialect miss and the Arabic wording; real recorded calls replace the synthetic noise test; human hand-off and feedback logging turn production traffic into a growing evaluation set.");
}

function closingSlide() {
  pres.addSection({ title: "Close" });
  const slide = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: "Close" });
  slide.addText("Questions and live demo", { placeholder: "title" });
  slide.addText([
    { text: "Code, notebook, evaluation and README in the te-assistant project", options: { breakLine: true } },
    { text: "uv run python app.py   →   http://127.0.0.1:7860", options: { fontFace: "Courier New", fontSize: 18, color: C.accent2 } },
  ], { placeholder: "body" });
  slide.addNotes("Hand over to questions, or go straight into the live demo if it wasn't done earlier.");
}

async function main(applyThemePath) {
  const evalData = require(path.join(__dirname, "eval_points.json"));
  titleSlide();
  resultsSlide();
  requirementsSlide();
  architectureSlide();
  modelsSlide();
  knowledgeSlide();
  retrievalSlide();
  thresholdSlide(evalData);
  voiceSlide();
  demoSlide();
  evaluationSlide();
  fixesSlide();
  deploymentSlide();
  nextStepsSlide();
  closingSlide();
  await pres.writeFile({ fileName: OUTPUT });
  const { applyTheme } = require(applyThemePath);
  await applyTheme(OUTPUT, THEME);
  console.log(`wrote ${OUTPUT}`);
}

main(process.argv[2]).catch((error) => {
  console.error(error);
  process.exit(1);
});
