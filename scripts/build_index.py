"""Build the te.eg knowledge base: crawl (or reuse cached pages) -> chunk -> embed -> store.

Usage:  uv run python scripts/build_index.py [--recrawl]
"""

import argparse
import logging

from te_assistant.config import settings
from te_assistant.factory import create_site_store
from te_assistant.ingestion.chunker import chunk_documents
from te_assistant.ingestion.cleaner import remove_boilerplate_lines
from te_assistant.ingestion.crawler import crawl_site, load_documents, save_documents

logger = logging.getLogger("build_index")


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--recrawl", action="store_true", help="fetch te.eg again instead of using cached pages")
    args = parser.parse_args()

    if args.recrawl or not settings.pages_file.exists():
        documents = crawl_site(settings.site_sitemap_url, settings.max_pages)
        save_documents(documents, settings.pages_file)
    else:
        documents = load_documents(settings.pages_file)
    documents = remove_boilerplate_lines(documents, settings.boilerplate_page_share)
    logger.info("Pages with content: %d", len(documents))

    chunks = chunk_documents(documents, settings.chunk_size, settings.chunk_overlap)
    logger.info("Embedding %d chunks with %s (this takes a few minutes)", len(chunks), settings.embed_model)
    store = create_site_store(settings)
    store.add(chunks)
    logger.info("Index ready: %d chunks in %s", len(store), settings.chroma_dir)


if __name__ == "__main__":
    main()
