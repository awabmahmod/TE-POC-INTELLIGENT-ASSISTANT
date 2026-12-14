"""Remove site-wide boilerplate (menus, footers) that the extractor sometimes keeps."""

from collections import Counter
from dataclasses import replace

from te_assistant.models import Document


def remove_boilerplate_lines(documents: list[Document], max_page_share: float) -> list[Document]:
    """Drop lines that appear on more than `max_page_share` of pages: real content is page-specific, menus are not."""
    line_page_counts = Counter(line for doc in documents for line in set(_lines(doc.text)))
    limit = max(2, int(len(documents) * max_page_share))
    cleaned = [
        replace(doc, text="\n".join(line for line in _lines(doc.text) if line_page_counts[line] <= limit))
        for doc in documents
    ]
    return [doc for doc in cleaned if doc.text]


def _lines(text: str) -> list[str]:
    return [line.strip() for line in text.splitlines() if line.strip()]
