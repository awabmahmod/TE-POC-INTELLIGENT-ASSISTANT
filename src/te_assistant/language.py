"""Language detection and Arabic text normalization."""

import re

from te_assistant.models import Language

_ARABIC_LETTER = re.compile(r"[؀-ۿ]")
_LATIN_LETTER = re.compile(r"[A-Za-z]")
_DIACRITICS = re.compile(r"[ً-ْـ]")  # tashkeel marks and tatweel
_ARABIC_VARIANTS = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ة": "ه", "ى": "ي"})
_WORD = re.compile(r"\w+")


def detect_language(text: str) -> Language:
    """Arabic if Arabic letters outnumber Latin letters, else English."""
    arabic = len(_ARABIC_LETTER.findall(text))
    latin = len(_LATIN_LETTER.findall(text))
    return "ar" if arabic > latin else "en"


def normalize(text: str) -> str:
    """Fold spelling variants so dialect and MSA spellings match (e.g. 'باقة' == 'باقه')."""
    return _DIACRITICS.sub("", text).translate(_ARABIC_VARIANTS).lower()


def tokenize(text: str) -> list[str]:
    return _WORD.findall(normalize(text))
