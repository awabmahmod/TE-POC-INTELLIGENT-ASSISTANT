"""Gradio UI: a Chat tab (the product) and a Diagnostics tab (for testing). No pipeline logic lives here.

Run:  uv run python app.py   ->  http://127.0.0.1:7860
"""

import functools
import logging
from collections.abc import Callable
from pathlib import Path

import gradio as gr
import ollama

from te_assistant.config import settings
from te_assistant.diagnostics import run_health_checks
from te_assistant.factory import create_assistant
from te_assistant.models import Answer, ChatTurn
from te_assistant.retrieval.store import HybridStore

EXAMPLE_QUESTIONS = [
    "What internet packages does WE offer for home?",
    "إزاي أدفع فاتورة التليفون الأرضي أونلاين؟",
    "عايز أعرف أسعار باقات النت الأرضي",
    "ما هي باقات Nitro MiFi؟",
]

assistant = create_assistant(settings)


# ---------- formatting (pure functions) ----------

def format_answer(answer: Answer) -> str:
    direction = "rtl" if answer.language == "ar" else "ltr"
    lines = [f'<div dir="{direction}">\n\n{answer.text}\n\n</div>']
    cited = answer.cited_sources()
    if cited:
        lines.append("\n**Sources**")
        lines += [f"{number}. {_source_link(chunk.title, chunk.source)}" for number, chunk in cited]
    return "\n".join(lines)


def _source_link(title: str, source: str) -> str:
    return f"[{title}]({source})" if source.startswith("http") else f"📄 {source}"


def _to_turns(chat: list[dict]) -> list[ChatTurn]:
    return [ChatTurn(role=message["role"], content=message["content"]) for message in chat]


def _friendly_errors(handler: Callable) -> Callable:
    """Show model-server problems as a readable message in the UI instead of a stack trace."""

    @functools.wraps(handler)
    def wrapper(*args):
        try:
            return handler(*args)
        except (ConnectionError, ollama.ResponseError) as error:
            raise gr.Error(f"Local model server problem ({error}). Is Ollama running? See the Diagnostics tab.")

    return wrapper


# ---------- chat handlers ----------

@_friendly_errors
def on_text(question: str, chat: list[dict], turns: list[dict], uploads: HybridStore | None):
    if not question.strip():
        return chat, turns, "", None, {}
    answer = assistant.ask_text(question, _to_turns(turns), uploads)
    return _record(question, answer, chat, turns) + ("", None, answer.timings)


@_friendly_errors
def on_voice(audio_path: str | None, chat: list[dict], turns: list[dict], uploads: HybridStore | None):
    if not audio_path:
        return chat, turns, None, None, {}
    answer = assistant.ask_voice(Path(audio_path), _to_turns(turns), uploads)
    return _record(f"🎤 {answer.transcript}", answer, chat, turns) + (None, answer.audio_path, answer.timings)


def _record(user_text: str, answer: Answer, chat: list[dict], turns: list[dict]) -> tuple[list[dict], list[dict]]:
    """Append to the visible chat (with sources) and to the plain history used for follow-up questions."""
    chat = chat + [{"role": "user", "content": user_text}, {"role": "assistant", "content": format_answer(answer)}]
    turns = turns + [{"role": "user", "content": user_text}, {"role": "assistant", "content": answer.text}]
    return chat, turns


@_friendly_errors
def on_upload(files: list[str] | None, uploads: HybridStore | None):
    if not files:
        return uploads, "No files uploaded yet."
    uploads = uploads or assistant.new_upload_store()
    paths = [Path(file) for file in files]
    chunk_count = assistant.index_files(paths, uploads)
    names = "\n".join(f"- ✅ {path.name}" for path in paths)
    return uploads, f"{names}\n\n{chunk_count} chunks indexed. Ask about them in the chat."


# ---------- diagnostics handlers ----------

def on_health_check() -> list[list[str]]:
    return [["✅" if check.ok else "❌", check.name, check.detail] for check in run_health_checks(assistant)]


@_friendly_errors
def on_search(query: str, uploads: HybridStore | None):
    result = assistant.search(query, uploads)
    rows = [
        [rank, round(item.score, 4), item.chunk.source, item.chunk.text[:300]]
        for rank, item in enumerate(result.chunks, start=1)
    ]
    in_scope = "in scope" if result.best_similarity >= settings.min_similarity else "OUT OF SCOPE (assistant would refuse)"
    return rows, f"Best vector similarity: **{result.best_similarity:.3f}** (threshold {settings.min_similarity}) → {in_scope}"


# ---------- layout ----------

def build_ui() -> gr.Blocks:
    with gr.Blocks(title="Telecom Egypt Assistant") as demo:
        gr.Markdown("# Telecom Egypt Assistant\nAsk in Arabic, English or Egyptian dialect, by typing or speaking.")
        turns = gr.State([])
        uploads = gr.State(None)
        timings = gr.JSON(visible=False)

        with gr.Tab("Chat"):
            with gr.Row():
                with gr.Column(scale=3):
                    chat = gr.Chatbot(label="Conversation", height=480)
                    with gr.Row():
                        question = gr.Textbox(placeholder="Type a question…", show_label=False, scale=5)
                        send = gr.Button("Send", variant="primary", scale=1)
                    mic = gr.Audio(sources=["microphone", "upload"], type="filepath", label="🎤 Ask by voice")
                    spoken = gr.Audio(label="🔊 Spoken answer", autoplay=True, interactive=False)
                    clear = gr.Button("Clear chat")
                with gr.Column(scale=1):
                    files = gr.File(
                        label="Upload documents (PDF, DOCX, TXT, HTML, images)",
                        file_count="multiple",
                        file_types=[".pdf", ".docx", ".txt", ".html", ".htm", ".png", ".jpg", ".jpeg", ".webp"],
                    )
                    upload_status = gr.Markdown("No files uploaded yet.")
                    gr.Examples(EXAMPLE_QUESTIONS, inputs=question, label="Try an example")

        with gr.Tab("Diagnostics"):
            health_button = gr.Button("Run health checks")
            health = gr.Dataframe(headers=["", "Check", "Detail"], interactive=False)
            gr.Markdown("### Retrieval only (no LLM)\nSee which chunks a question retrieves and why.")
            with gr.Row():
                search_query = gr.Textbox(placeholder="e.g. أسعار باقات الإنترنت", show_label=False, scale=5)
                search_button = gr.Button("Search", scale=1)
            scope = gr.Markdown()
            results = gr.Dataframe(headers=["Rank", "RRF score", "Source", "Text"], interactive=False, wrap=True)
            gr.Markdown("### Latency of the last request (seconds per stage)")
            last_timings = gr.JSON()

        chat_outputs = [chat, turns, question, spoken, timings]
        send.click(on_text, [question, chat, turns, uploads], chat_outputs)
        question.submit(on_text, [question, chat, turns, uploads], chat_outputs)
        gr.on([mic.stop_recording, mic.upload], on_voice, [mic, chat, turns, uploads], [chat, turns, mic, spoken, timings])
        timings.change(lambda value: value, timings, last_timings)
        clear.click(lambda: ([], [], None), None, [chat, turns, spoken])
        files.upload(on_upload, [files, uploads], [uploads, upload_status])
        health_button.click(on_health_check, None, health)
        search_button.click(on_search, [search_query, uploads], [results, scope])
        search_query.submit(on_search, [search_query, uploads], [results, scope])
        demo.load(on_health_check, None, health)
    return demo


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    build_ui().launch()
