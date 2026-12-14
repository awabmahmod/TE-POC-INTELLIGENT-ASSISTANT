"""Split documents into overlapping, paragraph-aligned chunks sized for retrieval."""

import hashlib

from te_assistant.models import Chunk, Document


def chunk_documents(documents: list[Document], size: int, overlap: int) -> list[Chunk]:
    return [chunk for doc in documents for chunk in split_into_chunks(doc, size, overlap)]


def split_into_chunks(doc: Document, size: int, overlap: int) -> list[Chunk]:
    """Pack whole paragraphs up to `size` chars; start each chunk with the tail of the previous one."""
    pieces = _pack_paragraphs(_paragraphs(doc.text, size), size, overlap)
    # The title is prepended so a chunk like "- 140 GB, 28 days" still knows which package it describes.
    return [
        Chunk(id=_chunk_id(doc.source, index), text=f"{doc.title}\n\n{piece}", source=doc.source, title=doc.title)
        for index, piece in enumerate(pieces)
    ]


def _paragraphs(text: str, size: int) -> list[str]:
    """Non-empty lines, with any line longer than `size` hard-split so no chunk overflows."""
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    return [line[start:start + size] for line in lines for start in range(0, len(line), size)]


def _pack_paragraphs(paragraphs: list[str], size: int, overlap: int) -> list[str]:
    chunks: list[str] = []
    current: list[str] = []
    for paragraph in paragraphs:
        if current and len("\n".join(current + [paragraph])) > size:
            chunks.append("\n".join(current))
            current = _tail(current, overlap)
        current.append(paragraph)
    if current:
        chunks.append("\n".join(current))
    return chunks


def _tail(paragraphs: list[str], max_chars: int) -> list[str]:
    """The last paragraphs that together fit in `max_chars` (the overlap carried into the next chunk)."""
    tail: list[str] = []
    for paragraph in reversed(paragraphs):
        if len("\n".join([paragraph] + tail)) > max_chars:
            break
        tail.insert(0, paragraph)
    return tail


def _chunk_id(source: str, index: int) -> str:
    return f"{hashlib.sha1(source.encode()).hexdigest()[:16]}-{index}"
