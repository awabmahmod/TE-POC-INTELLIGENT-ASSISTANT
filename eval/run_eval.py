"""Evaluate the assistant on eval/questions.jsonl.

Always (local, free):
  - retrieval hit@k: did the expected te.eg page appear in the top-k sources?
  - scope detection: are off-topic questions refused and on-topic ones answered?
  - similarity stats, to calibrate settings.min_similarity
Optional:
  --answers  generate full answers with the local LLM and check they cite a source
  --judge    grade answers against the reference with Claude Haiku (benchmark only; needs credentials)

Usage:  uv run python eval/run_eval.py [--answers] [--judge]
"""

import argparse
import json
import statistics
from dataclasses import asdict, dataclass
from pathlib import Path

from te_assistant.config import settings
from te_assistant.factory import create_assistant

EVAL_DIR = Path(__file__).parent
JUDGE_MODEL = "claude-haiku-5-5"
JUDGE_PROMPT = """You grade a customer-service answer against a reference answer.
Reply with exactly one word on the first line: CORRECT if the answer states the key facts of the reference
without contradicting it (extra correct detail is fine), PARTIAL if it has some key facts but misses or garbles
others, INCORRECT otherwise. On the second line give a one-sentence reason.

Question: {question}
Reference: {reference}
Answer: {answer}"""


@dataclass
class Result:
    question: str
    style: str
    in_scope: bool
    retrieval_hit: bool | None
    best_similarity: float
    predicted_in_scope: bool
    answer: str | None = None
    cites_source: bool | None = None
    judge_verdict: str | None = None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--answers", action="store_true", help="also generate answers with the local LLM")
    parser.add_argument("--judge", action="store_true", help="grade answers with Claude Haiku (implies --answers)")
    args = parser.parse_args()

    assistant = create_assistant(settings)
    questions = [json.loads(line) for line in (EVAL_DIR / "questions.jsonl").open(encoding="utf-8")]
    results = [evaluate(assistant, item, with_answer=args.answers or args.judge) for item in questions]
    if args.judge:
        grade_with_claude(results, questions)

    print_report(results)
    output = EVAL_DIR / "results.json"
    output.write_text(json.dumps([asdict(r) for r in results], ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\nDetails saved to {output}")


def evaluate(assistant, item: dict, with_answer: bool) -> Result:
    retrieval = assistant.search(item["question"], uploads=None)
    slug = item["expected_slug"]
    result = Result(
        question=item["question"],
        style=item["style"],
        in_scope=slug is not None,
        retrieval_hit=any(r.chunk.source.endswith(f"/{slug}") for r in retrieval.chunks) if slug else None,
        best_similarity=round(retrieval.best_similarity, 3),
        predicted_in_scope=retrieval.best_similarity >= settings.min_similarity,
    )
    if with_answer:
        answer = assistant.ask_text(item["question"], history=[], uploads=None)
        result.answer = answer.text
        result.cites_source = bool(answer.cited_sources())
    return result


def grade_with_claude(results: list[Result], questions: list[dict]) -> None:
    import anthropic  # optional dependency: uv sync --extra eval

    client = anthropic.Anthropic()
    for result, item in zip(results, questions):
        prompt = JUDGE_PROMPT.format(question=item["question"], reference=item["reference"], answer=result.answer)
        response = client.messages.create(
            model=JUDGE_MODEL,
            max_tokens=2048,
            output_config={"effort": "low"},
            messages=[{"role": "user", "content": prompt}],
        )
        if response.stop_reason == "refusal":
            result.judge_verdict = "JUDGE_REFUSED"
            continue
        text = next((block.text for block in response.content if block.type == "text"), "").strip()
        result.judge_verdict = text.splitlines()[0].strip().upper() if text else "NO_VERDICT"


def print_report(results: list[Result]) -> None:
    in_scope = [r for r in results if r.in_scope]
    off_scope = [r for r in results if not r.in_scope]

    print(f"Retrieval hit@{settings.top_k}: {_share(r.retrieval_hit for r in in_scope)}")
    for style in sorted({r.style for r in in_scope}):
        print(f"  {style:8s} {_share(r.retrieval_hit for r in in_scope if r.style == style)}")
    print(f"Answered when in scope:  {_share(r.predicted_in_scope for r in in_scope)}")
    print(f"Refused when off scope:  {_share(not r.predicted_in_scope for r in off_scope)}")
    print(
        f"Best similarity  in scope: min {min(r.best_similarity for r in in_scope):.3f} "
        f"median {statistics.median(r.best_similarity for r in in_scope):.3f} | "
        f"off scope: max {max((r.best_similarity for r in off_scope), default=0):.3f} "
        f"(threshold {settings.min_similarity})"
    )
    if any(r.answer is not None for r in in_scope):
        print(f"Answers citing a source: {_share(r.cites_source for r in in_scope)}")
    verdicts = [r.judge_verdict for r in in_scope if r.judge_verdict]
    if verdicts:
        print("Judge verdicts: " + ", ".join(f"{v}={verdicts.count(v)}" for v in sorted(set(verdicts))))

    misses = [r for r in in_scope if not r.retrieval_hit]
    for miss in misses:
        print(f"  MISS: {miss.question}")


def _share(flags) -> str:
    values = list(flags)
    return f"{sum(values)}/{len(values)} ({sum(values) / len(values):.0%})" if values else "n/a"


if __name__ == "__main__":
    main()
