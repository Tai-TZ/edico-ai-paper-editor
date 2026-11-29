"""Reporting-guideline checklist rules for Submission Preflight (``report.*``).

Randomised trials (CONSORT), systematic reviews (PRISMA 2020) and animal studies (ARRIVE 2.0) are
desk-rejected or sent back for a handful of items that are easy to forget: a trial registration
number, a participant/study flow diagram, how allocation was randomised and blinded, how the
sample size was chosen, a registered review protocol, the search strategy, a risk-of-bias
assessment. Each rule here looks for *any* recognisable mention of one item across the whole
source and reports the item missing when nothing is found.

These are keyword heuristics, not a checklist audit: the full guidelines have 25-40 items and most
need a human judgement ("is the description adequate?"). The rules therefore lean toward
recognising an item, as ``statements.py`` does — a false "missing" for an author who did report it
is the costlier error — and every rule is ``warning``/``info``, never ``critical``. The panel
links the official checklist so the author can do the real audit.

The guideline itself is declared by the author (``profile.reporting_guideline``); nothing here
guesses the study design. Matching is case-insensitive, English plus Vietnamese (accented and
unaccented), over the masked source so commented-out text never counts.
"""

from __future__ import annotations

import re

from src.services.preflight.catalogue import Finding
from src.services.preflight.source import PreflightSource

_FLAGS = re.IGNORECASE


def _terms(*alternatives: str) -> re.Pattern[str]:
    return re.compile("|".join(alternatives), _FLAGS)


# Trial registries: ClinicalTrials.gov, ISRCTN, ANZCTR, ChiCTR, DRKS, EU CTR / CTIS, CTRI, the WHO
# UTN, or the words themselves.
_TRIAL_REGISTRATION = _terms(
    r"\bNCT\d{8}\b",
    r"\bISRCTN\d{8}\b",
    r"\bACTRN\d{14}\b",
    r"\bChiCTR[-\w]*\d",
    r"\bDRKS\d{8}\b",
    r"\bEudraCT\b",
    r"\b\d{4}-\d{6}-\d{2}\b",  # EudraCT number
    r"\bCTRI/\d{4}/\d+/\d+",
    r"\bU1111-\d{4}-\d{4}\b",
    r"\btrial\s+regist(?:ration|ry|ered)\b",
    r"\bregistered\s+(?:at|with|in|on)\b[^.]{0,40}\b(?:clinicaltrials|registry|ISRCTN)",
    r"\bclinicaltrials\.gov\b",
    r"đăng\s+ký\s+thử\s+nghiệm",
    r"dang\s+ky\s+thu\s+nghiem",
)

# A flow diagram: named in prose/caption, or a figure file named after the guideline.
_FLOW_DIAGRAM = _terms(
    r"\bflow\s*(?:diagram|chart)\b",
    r"\bflowchart\b",
    r"\b(?:CONSORT|PRISMA)\s+(?:\d{4}\s+)?(?:diagram|flow|figure)\b",
    r"\b(?:participant|patient|study|selection)\s+flow\b",
    # Bounded on both sides of the keyword: "[^}]*flow[^}]*" is quadratic on a long unclosed path.
    r"\\includegraphics(?:\[[^\]\n]{0,200}\])?\{[^}\n]{0,200}(?:consort|prisma|flow)[^}\n]{0,200}\}",
    r"sơ\s+đồ\s+(?:luồng|dòng|chọn|PRISMA|CONSORT)",
    r"so\s+do\s+(?:luong|dong|chon|PRISMA|CONSORT)",
)

_RANDOMISATION = _terms(
    r"\brandomi[sz](?:ation|ed|ing)\b",
    r"\brandom(?:ly)?\s+(?:allocat|assign)",
    r"\ballocation\s+(?:concealment|sequence|ratio)\b",
    r"\bsealed\s+(?:opaque\s+)?envelopes?\b",
    r"\brandom\s+number\b",
    r"phân\s+bổ\s+ngẫu\s+nhiên|ngẫu\s+nhiên\s+hóa|chia\s+ngẫu\s+nhiên",
    r"phan\s+bo\s+ngau\s+nhien|ngau\s+nhien\s+hoa|chia\s+ngau\s+nhien",
)

_BLINDING = _terms(
    r"\b(?:single|double|triple|quadruple)[-\s]blind(?:ed)?\b",
    r"\bblind(?:ed|ing)\b",
    r"\bmask(?:ed|ing)\b",
    r"\bopen[-\s]label\b",
    r"\bunaware\s+of\s+(?:group|treatment|the\s+allocation)",
    r"làm\s+mù|mù\s+đôi|mù\s+đơn",
    r"lam\s+mu\b|mu\s+doi\b|mu\s+don\b",
)

_SAMPLE_SIZE = _terms(
    r"\bsample\s+size\b",
    r"\bpower\s+(?:analysis|calculation)\b",
    r"\b(?:statistical|a\s+priori)\s+power\b",
    r"\bpowered\s+to\b",
    r"\bG\*?Power\b",
    r"cỡ\s+mẫu|kích\s+thước\s+mẫu",
    r"co\s+mau\b|kich\s+thuoc\s+mau",
)

_PROTOCOL_REGISTRATION = _terms(
    r"\bPROSPERO\b",
    r"\bCRD\d{8,}\b",
    r"\bINPLASY\d*\b",
    r"\bprotocol\b[^.]{0,60}\bregist(?:ered|ration)\b",
    r"\bregist(?:ered|ration)\b[^.]{0,60}\bprotocol\b",
    r"\bosf\.io/\w+",
    r"đăng\s+ký\s+đề\s+cương|dang\s+ky\s+de\s+cuong",
)

_SEARCH_STRATEGY = _terms(
    r"\bsearch\s+(?:strateg(?:y|ies)|string|terms?|queries)\b",
    r"\b(?:databases?|sources)\s+(?:were\s+)?searched\b",
    r"\bwe\s+(?:systematically\s+)?searched\b",
    r"\b(?:PubMed|MEDLINE|Embase|Scopus|Web\s+of\s+Science|Cochrane\s+(?:Library|CENTRAL)|CINAHL|PsycINFO|IEEE\s+Xplore|ACM\s+Digital\s+Library)\b",
    r"chiến\s+lược\s+tìm\s+kiếm|chien\s+luoc\s+tim\s+kiem",
)

_RISK_OF_BIAS = _terms(
    r"\brisk\s+of\s+bias\b",
    r"\bRoB\s*-?\s*2\b",
    r"\bROBINS-[IE]\b",
    r"\bNewcastle[-\s]Ottawa\b",
    r"\bQUADAS(?:-2)?\b",
    r"\bJBI\s+critical\s+appraisal\b",
    r"\b(?:methodological\s+)?quality\s+(?:assessment|appraisal)\b",
    r"(?-i:\bGRADE\b)",  # the GRADE framework, upper case only — "grade" is an ordinary word
    r"nguy\s+cơ\s+sai\s+lệch|nguy\s+co\s+sai\s+lech",
)

_ELIGIBILITY = _terms(
    r"\b(?:eligibility|inclusion|exclusion)\s+criteri(?:a|on)\b",
    r"\b(?:were|was)\s+(?:included|excluded)\s+if\b",
    r"\bexcluded\s+from\s+(?:the\s+)?analys[ei]s\b",
    r"tiêu\s+chí\s+(?:lựa\s+chọn|chọn|loại\s+trừ)|tieu\s+chi\s+(?:lua\s+chon|chon|loai\s+tru)",
)

# ARRIVE essential 10, item 8 ("study animals"): species *and* a strain/line/genotype or sex. The
# rule asks for a strain/genotype or a sex/age descriptor next to the animals — the part most often
# left out ("mice were used").
_ANIMAL_DETAILS = _terms(
    r"\bC57BL(?:/\d+\w*)?\b",
    r"\bBALB/c\b",
    r"\bSprague[-\s]Dawley\b",
    r"\bWistar\b",
    r"\bCD-1\b",
    r"\b(?:strain|sub-?strain|genotype|transgenic|knock-?out|wild[-\s]type)\b",
    r"\b(?:male|female)\s+(?:mice|rats?|animals|zebrafish|rabbits?|pigs?|dogs?|sheep|macaques?)\b",
    r"\b(?:mice|rats?|animals)\b[^.]{0,40}\b(?:weeks?|months?)\s+(?:old|of\s+age)\b",
    r"chủng\s+(?:chuột|động\s+vật)|chung\s+(?:chuot|dong\s+vat)",
)

# rule id -> pattern. Shared items (randomisation, blinding, sample size, eligibility) use one rule
# id across guidelines; the finding's ``symbol`` names the guideline so the panel can say whose
# item it is.
_PATTERNS: dict[str, re.Pattern[str]] = {
    "report.trial_registration_missing": _TRIAL_REGISTRATION,
    "report.flow_diagram_missing": _FLOW_DIAGRAM,
    "report.randomisation_missing": _RANDOMISATION,
    "report.blinding_missing": _BLINDING,
    "report.sample_size_missing": _SAMPLE_SIZE,
    "report.protocol_registration_missing": _PROTOCOL_REGISTRATION,
    "report.search_strategy_missing": _SEARCH_STRATEGY,
    "report.risk_of_bias_missing": _RISK_OF_BIAS,
    "report.eligibility_criteria_missing": _ELIGIBILITY,
    "report.animal_details_missing": _ANIMAL_DETAILS,
}

# The items each guideline asks for, in checklist order.
GUIDELINE_ITEMS: dict[str, tuple[str, ...]] = {
    "consort": (
        "report.trial_registration_missing",
        "report.sample_size_missing",
        "report.randomisation_missing",
        "report.blinding_missing",
        "report.flow_diagram_missing",
    ),
    "prisma": (
        "report.protocol_registration_missing",
        "report.eligibility_criteria_missing",
        "report.search_strategy_missing",
        "report.risk_of_bias_missing",
        "report.flow_diagram_missing",
    ),
    "arrive": (
        "report.animal_details_missing",
        "report.sample_size_missing",
        "report.eligibility_criteria_missing",
        "report.randomisation_missing",
        "report.blinding_missing",
    ),
}


def check_reporting(src: PreflightSource, guideline: str) -> list[Finding]:
    """One finding per checklist item of ``guideline`` that nothing in the source mentions.

    The findings have no single location (an absent item is a property of the whole manuscript),
    so ``file`` is the main file and ``line`` stays ``None`` — the ``check_statements`` convention.
    An unknown guideline reports nothing.
    """
    items = GUIDELINE_ITEMS.get(guideline, ())
    if not items:
        return []
    corpus = "\n".join(masked for _path, masked in src.iter_masked())
    return [
        Finding(rule=rule, file=src.main_file, symbol=guideline.upper())
        for rule in items
        if not _PATTERNS[rule].search(corpus)
    ]
