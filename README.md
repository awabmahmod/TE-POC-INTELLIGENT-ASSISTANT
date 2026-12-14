# Telecom Egypt Intelligent Assistant (on-premises POC)

A voice and text assistant that answers customer questions from **te.eg** and from documents you upload.
It works in **Arabic, Egyptian dialect and English** and cites its sources.
Every model runs locally. No external API is used in the answer path.

## Demo
[![Teaser: dialect question, voice question, document upload, off-topic refusal and diagnostics](docs/media/teaser.gif)](docs/media/teaser.mp4)

Live screen captures of the running app (click the preview for the full 58-second video, with the real spoken answer). Model wait
times are cut out; the real voice turn takes about 7 s on a laptop GPU.

| Dialect question with cited answer | Voice question, spoken answer |
|---|---|
| ![Dialect question](docs/media/chat_dialect.png) | ![Voice answer](docs/media/voice_answer.png) |
| **Uploaded image, answered from it** | **Off-topic question, polite refusal** |
| ![Document upload](docs/media/document_upload.png) | ![Off-topic refusal](docs/media/off_topic.png) |
| **Diagnostics: health checks and retrieval-only search** | **Start screen** |
| ![Diagnostics](docs/media/diagnostics.png) | ![Home](docs/media/home.png) |

## How it works
| Stage | Local component |
|---|---|
| Speech → text | faster-whisper `large-v3-turbo` (int8, GPU if available, VAD noise filtering, language restricted to Arabic or English) |
| Knowledge base | te.eg sitemap → trafilatura main-text extraction → paragraph chunks |
| Retrieval | `bge-m3` embeddings (Ollama) in ChromaDB **+** BM25 keywords, merged with Reciprocal Rank Fusion; a small glossary adds te.eg's own wording to the search (e.g. الإلكترونيات → أجهزة, استلف → سلفني) |
| Answer | `qwen3.5:4b` (Ollama, thinking off), grounded prompt with `[n]` citations, a friendly reply to greetings and a polite refusal when out of scope |
| Uploaded images | `qwen3.5:4b`, the same model, reads the text in the image (Arabic and English) |
| Text → speech | Piper voices `ar_JO-kareem-medium` / `en_US-lessac-medium` (with automatic Arabic diacritization) |
| UI | Gradio: Chat tab plus Diagnostics tab |

## Requirements
- Windows, Linux or macOS. Python 3.11 is installed automatically by `uv`.
- [uv](https://docs.astral.sh/uv/) and [Ollama](https://ollama.com/download)
- Optional: an NVIDIA GPU with 8 GB or more. Everything also runs on CPU, just slower.
- About 12 GB of free disk space for models.
- About 10 GB of free RAM for voice. Whisper, the answer model and the embedder are all loaded at once;
  with browsers and Docker open on a 24 GB laptop, voice turns failed with CUDA or allocation errors.

## Setup
```bash
# 1. Local models (one time, ~4.5 GB)
ollama pull qwen3.5:4b
ollama pull bge-m3

# 2. Python environment
cd te-assistant
uv sync

# 3. TTS voices (~120 MB)
uv run python -m piper_tts.download_voices --data-dir data/voices ar_JO-kareem-medium en_US-lessac-medium

# 4. Build the te.eg knowledge base (crawl ~800 pages, then embed; cached in data/)
uv run python scripts/build_index.py            # add --recrawl to refresh from te.eg
```
The Whisper model (~1.6 GB) downloads automatically on first start.

## Run
```bash
uv run python app.py
```
Then open http://127.0.0.1:7860.
- **Chat tab:** type a question, or record or upload audio. A voice question gets a spoken answer plus text.
  Uploaded files are indexed for your session and searched together with te.eg.
- **Diagnostics tab:** health checks, retrieval-only search (which chunks a question hits, and their scores), and per-stage latency.

On Windows, set `PYTHONUTF8=1` before running scripts that print Arabic to the console.

## Tests and evaluation
```bash
uv run pytest -q                    # unit tests for the pure logic (no models needed)
uv run python eval/run_eval.py      # retrieval hit@5 on eval/questions.jsonl (local, free)
uv run python eval/run_eval.py --answers                        # also generates answers and checks they cite a source
uv run python eval/run_eval.py --voice "data/real mic audio test data"   # adds real-mic recordings (eval/voice_questions.jsonl)
uv run python eval/run_eval.py --judge   # adds an LLM judge for answer quality (benchmark only, needs ANTHROPIC_API_KEY)
```

## Re-recording the demo video
The teaser is built from live captures of the app with [HyperFrames](https://hyperframes.heygen.com) (HTML → MP4):
```bash
uv run python app.py                                            # in one terminal
node docs/teaser/record_demo.mjs <voice-question.wav>           # drives the app, writes clips + screenshots
node docs/teaser/build_composition.mjs                          # writes the scenes from docs/teaser/assets/clips.json
cd docs/teaser && npx hyperframes render -o ../media/teaser.mp4
```

## Configuration
All settings are in [`src/te_assistant/config.py`](src/te_assistant/config.py). Any field can be overridden with an
environment variable of the same name in upper case (see `.env.example`), e.g. `WHISPER_DEVICE=cpu`.

## Project layout
```
app.py                      Gradio UI (no pipeline logic)
scripts/build_index.py      crawl → chunk → embed → store
src/te_assistant/
  assistant.py              orchestrator: text/voice question → Answer
  factory.py                wires concrete models into the assistant
  ingestion/                crawler, file loaders, chunker
  retrieval/                embedder, hybrid store (vector + BM25), RRF retriever, query glossary
  generation/               prompts, Ollama chat and vision clients
  speech/                   Whisper ASR, Piper TTS
  diagnostics.py            health checks for the UI
notebooks/walkthrough.ipynb step-by-step explanation of the ASR and RAG pipeline
eval/                       text and voice question sets, evaluation script
tests/                      unit tests
```
