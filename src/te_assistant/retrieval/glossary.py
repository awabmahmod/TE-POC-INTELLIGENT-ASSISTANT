"""Add te.eg's own wording to a search query, so the words customers say find pages that use other words.

Each entry maps everyday or dialect wording to the terms in te.eg's page titles: the site sells "أجهزة" (devices),
never "إلكترونيات", and handles faults under "الشكاوي" on its contact page. Only the search query is expanded;
the model still answers the customer's own question.
"""

import re

from te_assistant.language import normalize

# Patterns run on normalized text (alef forms folded to ا, ة to ه, ى to ي).
_SITE_TERMS = (
    # "Borrow" as أتسلف / سلفة, or as استلف, which Whisper can hear as "ستلف": te.eg's "خدمة سلفني".
    (re.compile(r"سلف|ستلف"), "خدمة سلفني"),
    # "أجهزة WE | موبايلات وراوترات وإكسسوارات"
    (re.compile(r"الكترون"), "أجهزة موبايلات راوترات إكسسوارات"),
    # Technician, fault, repair: "اتصل بنا ... للاستفسارات والشكاوي"
    (re.compile(r"\b[بل]?فني\b|عطل|يصلح|تصليح|اصلاح"), "اتصل بنا الشكاوي خدمة العملاء"),
    # Internet ("نت", "داتا") for a mobile: "باقات إنترنت موبايل" (WE Nitro)
    (re.compile(r"(نت|داتا).*(موبايل|محمول)|(موبايل|محمول).*(نت|داتا)"), "باقات إنترنت موبايل Nitro"),
)


def add_site_terms(query: str) -> str:
    folded = normalize(query)
    terms = [site_terms for pattern, site_terms in _SITE_TERMS if pattern.search(folded)]
    return " ".join([query, *terms])
