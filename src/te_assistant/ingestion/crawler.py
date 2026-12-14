"""Collect te.eg pages via the site's sitemap and extract their main text (no navigation, footers or scripts)."""

import json
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import requests
import trafilatura

from te_assistant.models import Document

logger = logging.getLogger(__name__)

_LOC = re.compile(r"<loc>(.*?)</loc>")
_HEADERS = {"User-Agent": "TE-Assistant-POC/1.0 (research crawler)"}
_TIMEOUT_SECONDS = 30
_MIN_TEXT_CHARS = 80
_WORKERS = 8


def crawl_site(sitemap_url: str, max_pages: int) -> list[Document]:
    urls = list_sitemap_urls(sitemap_url)[:max_pages]
    logger.info("Fetching %d pages", len(urls))
    with ThreadPoolExecutor(max_workers=_WORKERS) as pool:
        pages = pool.map(fetch_page, urls)
    return [page for page in pages if page is not None]


def list_sitemap_urls(sitemap_url: str) -> list[str]:
    """Expand a sitemap index into the unique page URLs it lists."""
    urls: dict[str, None] = {}  # dict keeps insertion order and removes duplicates
    for loc in _read_locs(sitemap_url):
        children = _read_locs(loc) if "sitemap.xml" in loc else [loc]
        urls.update(dict.fromkeys(children))
    return list(urls)


def fetch_page(url: str) -> Document | None:
    try:
        response = requests.get(url, headers=_HEADERS, timeout=_TIMEOUT_SECONDS)
        response.raise_for_status()
    except requests.RequestException as error:
        logger.warning("Skipping %s: %s", url, error)
        return None

    extracted = trafilatura.extract(
        response.text, output_format="json", with_metadata=True, include_tables=True
    )
    if not extracted:
        return None
    page = json.loads(extracted)
    text = page.get("text") or ""
    if len(text) < _MIN_TEXT_CHARS:
        return None
    return Document(text=text, source=url, title=page.get("title") or url)


def save_documents(documents: list[Document], path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as file:
        for doc in documents:
            file.write(json.dumps(doc.__dict__, ensure_ascii=False) + "\n")


def load_documents(path: Path) -> list[Document]:
    with path.open(encoding="utf-8") as file:
        return [Document(**json.loads(line)) for line in file]


def _read_locs(url: str) -> list[str]:
    response = requests.get(url, headers=_HEADERS, timeout=_TIMEOUT_SECONDS)
    response.raise_for_status()
    return [loc.replace("&amp;", "&") for loc in _LOC.findall(response.text)]
