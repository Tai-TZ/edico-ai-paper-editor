"""Lexical similarity between a manuscript and candidate papers (TF-IDF cosine, no model, no network).

Deliberately simple and explainable: a researcher sees *which* terms two abstracts share, not an
opaque embedding score. Features are unigrams plus adjacent-word bigrams; a stopword breaks a bigram,
so "learning of graphs" never yields "learning graph". Tokens are lowercased and plural-folded
("networks" → "network"); every feature remembers its most common surface form for display.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass, field

# Bounded so every match is short and matching stays linear on any input (CodeQL
# py/polynomial-redos): a longer "word" is split, which no real term needs.
_WORD_RE = re.compile(r"[a-z][a-z0-9]{0,39}(?:-[a-z0-9]{1,20}){0,4}")
_BIGRAM_WEIGHT = 1.5

# English function words plus academic boilerplate that every abstract shares.
STOPWORDS = frozenset(
    """
    a about above across after again against all almost along already also although always am among an and
    another any are around as at be because been before being below between both but by can cannot could did
    do does doing done down during each either else enough even ever every few for from further had has have
    having he her here hers him his how however i if in into is it its itself just least less like made make
    makes many may me might more most much must my neither no nor not now of off often on once one only onto
    or other others otherwise our ours out over own per perhaps rather same she should since so some such than
    that the their theirs them themselves then there therefore these they this those though through thus to
    too toward towards under until up upon us very via was we well were what when where whether which while
    who whom whose why will with within without would yet you your
    paper papers propose proposes proposed present presents presented show shows shown study studies studied
    approach approaches method methods methodology result results new novel based using use used uses work
    works also et al first second third two three four five several various different respectively thereby
    furthermore moreover addition demonstrate demonstrates demonstrated experiment experiments experimental
    evaluate evaluated evaluation existing recent recently significant significantly state art outperform
    outperforms achieve achieves achieved effective efficient effectively problem problems task tasks able
    introduce introduces introduced provide provides provided find found finding findings investigate
    investigated aim aims way ways number large small high low better best good including include includes
    given respect terms term within key important however eg ie fig figure table section
    """.split()
)


def _fold(word: str) -> str:
    """Cheap plural folding; never touches words where the trailing 's' is part of the stem."""
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 3 and word.endswith("s") and not word.endswith(("ss", "us", "is", "sis")):
        return word[:-1]
    return word


@dataclass
class TermProfile:
    """Feature counts of one text plus the surface form each feature was seen as."""

    counts: Counter[str] = field(default_factory=Counter)
    surface: dict[str, Counter[str]] = field(default_factory=dict)

    def add(self, feature: str, text: str, weight: int = 1) -> None:
        self.counts[feature] += weight
        self.surface.setdefault(feature, Counter())[text] += 1

    def display(self, feature: str) -> str:
        forms = self.surface.get(feature)
        return forms.most_common(1)[0][0] if forms else feature


def profile(text: str, *, weight: int = 1, into: TermProfile | None = None) -> TermProfile:
    """Unigram + bigram profile of ``text`` (plain text, any case)."""
    result = into or TermProfile()
    previous: tuple[str, str] | None = None  # (folded, surface) of the previous content word
    for match in _WORD_RE.finditer((text or "").lower()):
        word = match.group(0)
        if word in STOPWORDS or len(word) < 3 or word.isdigit():
            previous = None
            continue
        folded = _fold(word)
        result.add(folded, word, weight)
        if previous is not None:
            result.add(f"{previous[0]} {folded}", f"{previous[1]} {word}", weight)
        previous = (folded, word)
    return result


def _weights(counts: Counter[str], idf: dict[str, float]) -> dict[str, float]:
    vector = {
        feat: (1.0 + math.log(n)) * idf.get(feat, 1.0) * (_BIGRAM_WEIGHT if " " in feat else 1.0)
        for feat, n in counts.items()
    }
    norm = math.sqrt(sum(v * v for v in vector.values()))
    return {feat: v / norm for feat, v in vector.items()} if norm else {}


@dataclass(frozen=True)
class Similarity:
    score: float  # cosine in [0, 1]
    shared: list[str]  # display forms of the features contributing most, best first


def compare(query: TermProfile, candidates: list[TermProfile], *, shared_limit: int = 6) -> list[Similarity]:
    """Cosine similarity of ``query`` against every candidate, IDF taken over the whole set."""
    docs = [query, *candidates]
    df: Counter[str] = Counter()
    for doc in docs:
        df.update(doc.counts.keys())
    total = len(docs)
    idf = {feat: math.log((1 + total) / (1 + n)) + 1.0 for feat, n in df.items()}
    q = _weights(query.counts, idf)
    out: list[Similarity] = []
    for doc in candidates:
        d = _weights(doc.counts, idf)
        contributions = sorted(((q[f] * d[f], f) for f in q.keys() & d.keys()), reverse=True)
        score = sum(c for c, _ in contributions)
        shared: list[str] = []
        taken: list[str] = []  # folded features already shown
        for _c, feat in contributions:
            # A bigram already says more than its parts; skip a unigram it covers, and a bigram
            # whose words are both already shown.
            words = feat.split()
            if any(f" {feat} " in f" {t} " for t in taken) or (len(words) > 1 and all(w in taken for w in words)):
                continue
            label = query.display(feat)
            if label not in shared:
                shared.append(label)
                taken.append(feat)
            if len(shared) >= shared_limit:
                break
        out.append(Similarity(score=round(min(1.0, score), 4), shared=shared))
    return out


_PHRASE_BREAK_RE = re.compile(r"[.,;:!?()\[\]{}\"\u201c\u201d]")


def _candidate_phrases(text: str) -> list[tuple[str, str]]:
    """RAKE-style candidates: runs of 1-4 content words between stopwords and punctuation.

    Returns ``(folded, surface)`` pairs. A run of three or more words also contributes its 2-word
    windows (a run longer than four: its 2- and 3-word windows instead of itself), so "message
    passing model" and "message passing scales" both count towards "message passing".
    """
    out: list[tuple[str, str]] = []
    for chunk in _PHRASE_BREAK_RE.split((text or "").lower()):
        run: list[str] = []
        for match in [*_WORD_RE.finditer(chunk), None]:
            word = match.group(0) if match else ""
            if match and word not in STOPWORDS and len(word) >= 3 and not word.isdigit():
                run.append(word)
                continue
            if run and len(run) <= 4:
                out.append((" ".join(_fold(w) for w in run), " ".join(run)))
            if len(run) >= 3:  # its 2-word windows (and 3-word ones for a long run) count too
                for size in (2, 3) if len(run) > 4 else (2,):
                    for i in range(len(run) - size + 1):
                        window = run[i : i + size]
                        out.append((" ".join(_fold(w) for w in window), " ".join(window)))
            run = []
    return out


def _fold_phrase(phrase: str) -> str:
    return " ".join(_fold(w) for w in _WORD_RE.findall(phrase.lower()))


def key_terms(title: str, abstract: str, keywords: list[str], *, limit: int = 8) -> list[str]:
    """Search phrases for a manuscript: author keywords first, then salient title/abstract phrases.

    A phrase is salient when it is in the title or repeats in the abstract; multi-word phrases win
    over their parts, and a phrase contained in one already chosen is skipped.
    """
    terms: list[str] = []
    folded_terms: list[str] = []

    def covered(folded: str) -> bool:
        return any(f" {folded} " in f" {t} " for t in folded_terms)

    for keyword in keywords:
        phrase = " ".join(keyword.split()).strip(" .;,").lower()
        folded = _fold_phrase(phrase)
        if 2 < len(phrase) <= 80 and folded and not covered(folded):
            terms.append(phrase)
            folded_terms.append(folded)
        if len(terms) >= limit:
            return terms

    scores: Counter[str] = Counter()
    surface: dict[str, Counter[str]] = {}
    for weight, text in ((3, title), (1, abstract)):
        for folded, form in _candidate_phrases(text):
            scores[folded] += weight
            surface.setdefault(folded, Counter())[form] += 1
    ranked = sorted(
        ((n * (1 + 0.6 * (len(f.split()) - 1)), f) for f, n in scores.items() if n >= 2),
        reverse=True,
    )
    for _score, folded in ranked:
        if covered(folded):
            continue
        terms.append(surface[folded].most_common(1)[0][0])
        folded_terms.append(folded)
        if len(terms) >= limit:
            break
    return terms


def claim_terms(sentence: str, *, limit: int = 6) -> list[str]:
    """Search phrases for one claim: its runs of content words, longest first.

    A single sentence has no repeated phrases to rank by frequency (``key_terms`` needs them), so
    the runs between stopwords and punctuation are taken as they are, cut into chunks of at most
    four words, multi-word chunks first ("graph neural networks" before "accuracy").
    """
    chunks: list[tuple[int, int, str]] = []  # (-words, position, phrase)
    position = 0
    for piece in _PHRASE_BREAK_RE.split((sentence or "").lower()):
        run: list[str] = []
        for match in [*_WORD_RE.finditer(piece), None]:
            word = match.group(0) if match else ""
            if match and word not in STOPWORDS and len(word) >= 3 and not word.isdigit():
                run.append(word)
                continue
            for start in range(0, len(run), 4):
                chunk = run[start : start + 4]
                chunks.append((-len(chunk), position, " ".join(chunk)))
                position += 1
            run = []
    out: list[str] = []
    for _neg, _pos, phrase in sorted(chunks):
        if phrase not in out:
            out.append(phrase)
        if len(out) >= limit:
            break
    return out
