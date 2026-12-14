"""Text-to-speech with Piper (small offline ONNX voices for Arabic and English)."""

import re
import uuid
import wave
from pathlib import Path

from piper_tts import PiperVoice

from te_assistant.models import Language

_CITATION = re.compile(r"\[\d+\]")
_URL = re.compile(r"https?://\S+")
_MARKDOWN = re.compile(r"[*#_`>|]")


class PiperSynthesizer:
    def __init__(self, voices_dir: Path, voice_by_language: dict[str, str], output_dir: Path) -> None:
        self._voices = {
            language: PiperVoice.load(voices_dir / f"{name}.onnx", download_dir=voices_dir)
            for language, name in voice_by_language.items()
        }
        self._output_dir = output_dir
        self._output_dir.mkdir(parents=True, exist_ok=True)

    def synthesize(self, text: str, language: Language) -> Path:
        path = self._output_dir / f"{uuid.uuid4().hex}.wav"
        with wave.open(str(path), "wb") as wav_file:
            self._voices[language].synthesize_wav(speakable_text(text), wav_file)
        return path


def speakable_text(text: str) -> str:
    """Remove what should be read, not heard: citation markers, links and markdown symbols."""
    for pattern in (_CITATION, _URL, _MARKDOWN):
        text = pattern.sub(" ", text)
    return re.sub(r"\s+", " ", text).strip()
