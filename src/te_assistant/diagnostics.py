"""Health checks shown in the UI's Diagnostics tab."""

from dataclasses import dataclass

import ollama

from te_assistant.assistant import Assistant


@dataclass(frozen=True)
class Check:
    name: str
    ok: bool
    detail: str


def run_health_checks(assistant: Assistant) -> list[Check]:
    settings = assistant.settings
    installed = _installed_ollama_models(settings.ollama_host)
    checks = [Check("Ollama server", installed is not None, settings.ollama_host)]
    for model in (settings.chat_model, settings.embed_model, settings.vision_model):
        present = installed is not None and _is_installed(model, installed)
        checks.append(Check(f"Model {model}", present, "installed" if present else f"run: ollama pull {model}"))
    indexed = len(assistant.site_store)
    checks.append(Check("te.eg index", indexed > 0, f"{indexed} chunks"))
    checks.append(Check("Speech recognition", True, f"{settings.whisper_model} on {assistant.transcriber.device}"))
    return checks


def _installed_ollama_models(host: str) -> set[str] | None:
    try:
        return {model.model for model in ollama.Client(host=host).list().models}
    except (ConnectionError, ollama.ResponseError):
        return None


def _is_installed(model: str, installed: set[str]) -> bool:
    return model in installed or f"{model}:latest" in installed
