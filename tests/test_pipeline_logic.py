"""Fast tests for the pure logic (no models, no network)."""

from te_assistant.assistant import _last_user_message, _search_query
from te_assistant.ingestion.chunker import split_into_chunks
from te_assistant.ingestion.cleaner import remove_boilerplate_lines
from te_assistant.language import detect_language, normalize
from te_assistant.models import Answer, ChatTurn, Chunk, Document, Rankings
from te_assistant.retrieval.glossary import add_site_terms
from te_assistant.retrieval.retriever import Retriever, reciprocal_rank_fusion
from te_assistant.speech.asr import pick_language
from te_assistant.speech.tts import speakable_text


def _chunk(id_: str) -> Chunk:
    return Chunk(id=id_, text=id_, source=f"https://te.eg/{id_}", title=id_)


def test_detect_language_handles_arabic_english_and_mixed_dialect():
    assert detect_language("How do I pay my bill?") == "en"
    assert detect_language("عايز أعرف أسعار باقات النت") == "ar"
    assert detect_language("عايز باقة WE Gold") == "ar"


def test_normalize_folds_arabic_spelling_variants():
    assert normalize("باقة") == normalize("باقه")
    assert normalize("إنترنت") == normalize("انترنت")


def test_chunks_respect_size_keep_title_and_overlap():
    paragraphs = [f"Paragraph {i} " + "x" * 90 for i in range(20)]
    doc = Document(text="\n".join(paragraphs), source="https://te.eg/page", title="Page Title")

    chunks = split_into_chunks(doc, size=400, overlap=150)

    assert len(chunks) > 1
    assert all(chunk.text.startswith("Page Title\n\n") for chunk in chunks)
    assert all(len(chunk.text) <= 400 + len("Page Title\n\n") for chunk in chunks)
    last_line_of_first = chunks[0].text.splitlines()[-1]
    assert last_line_of_first in chunks[1].text  # overlap carried over
    assert len({chunk.id for chunk in chunks}) == len(chunks)


def test_boilerplate_lines_repeated_across_pages_are_removed():
    pages = [Document(text=f"Menu\nHome\nPackage {i} costs {i * 10} EGP", source=f"u{i}", title="t") for i in range(10)]
    cleaned = remove_boilerplate_lines(pages, max_page_share=0.3)
    assert cleaned[3].text == "Package 3 costs 30 EGP"


def test_rrf_rewards_chunks_ranked_well_by_both_retrievers():
    a, b, c = _chunk("a"), _chunk("b"), _chunk("c")
    fused = reciprocal_rank_fusion([[a, b, c], [b, c, a]], k=60)
    assert [item.chunk.id for item in fused][0] == "b"


class _FakeStore:
    def __init__(self, dense: list[tuple[Chunk, float]], lexical: list[Chunk]) -> None:
        self._rankings = Rankings(dense=dense, lexical=lexical)

    def rank(self, query: str, query_vector: list[float], limit: int) -> Rankings:  # noqa: ARG002
        return self._rankings


class _FakeEmbedder:
    def embed(self, texts):
        return [[0.0] for _ in texts]


def test_small_unrelated_upload_store_does_not_outrank_relevant_site_chunks():
    site = _FakeStore(dense=[(_chunk("site-1"), 0.80), (_chunk("site-2"), 0.70)], lexical=[_chunk("site-1")])
    upload = _FakeStore(dense=[(_chunk("upload"), 0.30)], lexical=[])
    retriever = Retriever(_FakeEmbedder(), top_k=5, candidates=20, rrf_k=60, min_similarity=0.5)

    result = retriever.retrieve("question", [site, upload])

    assert [item.chunk.id for item in result.chunks] == ["site-1", "site-2"]
    assert result.best_similarity == 0.80


def test_follow_up_search_query_includes_previous_question():
    history = [ChatTurn("user", "خط طلاب المدارس بكام؟"), ChatTurn("assistant", "5 جنيه [1]")]
    assert _search_query("how do I activate it?", _last_user_message(history)) == (
        "خط طلاب المدارس بكام؟ how do I activate it?"
    )
    assert _search_query("first question", _last_user_message([])) == "first question"


def test_cited_sources_returns_only_cited_numbers():
    answer = Answer(text="Price is 140 EGP [2]. Valid 28 days [2][3].", language="en",
                    sources=[_chunk("a"), _chunk("b"), _chunk("c")])
    assert [number for number, _ in answer.cited_sources()] == [2, 3]


def test_speakable_text_drops_citations_links_and_markdown():
    assert speakable_text("**Price**: 140 EGP [1] see https://te.eg/x") == "Price : 140 EGP see"


def test_pick_language_compares_only_arabic_and_english():
    # Open detection would say Persian here; Arabic still beats English, so the clip is transcribed as Arabic.
    assert pick_language([("fa", 0.55), ("ar", 0.30), ("en", 0.10)]) == "ar"
    assert pick_language([("en", 0.48), ("ar", 0.45)]) == "en"


def test_add_site_terms_adds_te_eg_wording_for_customer_words():
    assert "سلفني" in add_site_terms("عايز اعرف استلف رصيد ازاي")
    assert "سلفني" in add_site_terms("أعرف ستلف رصيد")  # Whisper drops the first letter of استلف
    assert "أجهزة" in add_site_terms("ايه المنتجات المتاحه فالالكترونيات")
    assert "الشكاوي" in add_site_terms("ازاي اتصل بفني عشان يصلح الخط")
    assert "Nitro" in add_site_terms("ازاي اعمل باقه نت للموبايل")


def test_add_site_terms_leaves_other_queries_unchanged():
    for query in ("ازيك", "How do I pay my bill?", "باقات الإنترنت المنزلي", "الإمكانية الفنية"):
        assert add_site_terms(query) == query
