"""Speech-to-text with faster-whisper (Whisper large-v3-turbo): Arabic, Egyptian dialect and English."""

from collections.abc import Iterable
from pathlib import Path

import ctranslate2
from faster_whisper import WhisperModel, decode_audio

from te_assistant.models import Language, Transcript

# Priming Whisper with domain words improves spelling of brand and product terms in noisy, dialectal speech.
_DOMAIN_VOCABULARY = "WE, Telecom Egypt, المصرية للاتصالات, باقة, باقات, فاتورة, إنترنت أرضي, رصيد, شحن, جيجا, ميجا"
_BEAM_SIZE = 5


class WhisperTranscriber:
    def __init__(self, model_name: str, device: str, compute_type: str) -> None:
        self.device = _resolve_device(device)
        self._model = WhisperModel(model_name, device=self.device, compute_type=compute_type)

    def transcribe(self, audio_path: Path) -> Transcript:
        audio = decode_audio(str(audio_path))
        _, _, probabilities = self._model.detect_language(audio, vad_filter=True)
        language = pick_language(probabilities)
        segments, _ = self._model.transcribe(
            audio,
            language=language,  # forced: free detection can decode Arabic speech as English text
            beam_size=_BEAM_SIZE,
            vad_filter=True,  # drops silence and background noise before decoding
            initial_prompt=_DOMAIN_VOCABULARY,
            condition_on_previous_text=False,  # avoids repeated text on short clips
        )
        text = " ".join(segment.text.strip() for segment in segments).strip()
        return Transcript(text=text, language=language)


def pick_language(probabilities: Iterable[tuple[str, float]]) -> Language:
    """Choose Arabic or English, whichever Whisper rates higher.

    The assistant serves only these two, so a short clip that Whisper's open detection labels as another language
    (Persian, Urdu) or wrongly as English is still decided by the Arabic-vs-English comparison alone.
    """
    scores = dict(probabilities)
    return "ar" if scores.get("ar", 0.0) >= scores.get("en", 0.0) else "en"


def _resolve_device(device: str) -> str:
    if device != "auto":
        return device
    return "cuda" if ctranslate2.get_cuda_device_count() > 0 else "cpu"
