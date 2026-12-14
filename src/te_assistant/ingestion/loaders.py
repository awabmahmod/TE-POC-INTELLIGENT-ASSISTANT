"""Turn user-uploaded files (PDF, DOCX, TXT, HTML, images) into Documents."""

from collections.abc import Callable
from pathlib import Path

import docx
import trafilatura
from pypdf import PdfReader

from te_assistant.models import Document

ImageReader = Callable[[Path], str]

IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt", ".html", ".htm"} | IMAGE_EXTENSIONS


def load_file(path: Path, read_image: ImageReader) -> list[Document]:
    """Load one file; PDFs yield one Document per page so citations can point to a page."""
    extension = path.suffix.lower()
    if extension == ".pdf":
        return _load_pdf(path)
    if extension in IMAGE_EXTENSIONS:
        return _single(path, read_image(path))
    text_loaders = {".docx": _read_docx, ".txt": _read_txt, ".html": _read_html, ".htm": _read_html}
    if extension not in text_loaders:
        raise ValueError(f"Unsupported file type: {extension}")
    return _single(path, text_loaders[extension](path))


def _load_pdf(path: Path) -> list[Document]:
    pages = PdfReader(path).pages
    return [
        Document(text=text, source=f"{path.name} (p. {number})", title=path.name)
        for number, page in enumerate(pages, start=1)
        if (text := (page.extract_text() or "").strip())
    ]


def _read_docx(path: Path) -> str:
    return "\n\n".join(paragraph.text for paragraph in docx.Document(path).paragraphs)


def _read_txt(path: Path) -> str:
    return path.read_text(encoding="utf-8", errors="ignore")


def _read_html(path: Path) -> str:
    return trafilatura.extract(_read_txt(path), include_tables=True) or ""


def _single(path: Path, text: str) -> list[Document]:
    text = text.strip()
    return [Document(text=text, source=path.name, title=path.name)] if text else []
