#!/usr/bin/env python3
"""Build the English word list of the editor's spelling check (``frontend/assets/spelling/english.txt``).

The words come from SCOWL, sizes 10 to 60, American and British, as packed in the npm package
``wordlist-english``, and the names from its Hunspell dictionaries, ``dictionary-en`` and
``dictionary-en-gb`` (license of all: ``LICENSES/LicenseRef-SCOWL.txt``). Size 60 is what SCOWL recommends for
spelling checkers: the larger lists hold rare words that hide a slip (``calender``). Terms of science that
SCOWL does not have are in ``scripts/science_terms.txt``, one per line.

Three blocks with an empty line between them: common words, the others, and names in small letters. Every line
starts with one base-36 digit: how many letters it shares with the word before.

Usage (needs ``npm``):
    python scripts/build_dictionary.py
"""

from __future__ import annotations

import io
import json
import re
import subprocess
import tarfile
import tempfile
from collections.abc import Iterable
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "frontend" / "assets" / "spelling" / "english.txt"
TERMS = ROOT / "scripts" / "science_terms.txt"
WORDS_PACKAGE = "wordlist-english@1.2.1"
NAMES_PACKAGES = ("dictionary-en@4.0.0", "dictionary-en-gb@3.0.0")
NAME = re.compile(r"[A-Z][a-z]{2,}")
COMMON_SIZES = (10, 20, 35)
OTHER_SIZES = (40, 50, 55, 60)
VARIANTS = ("english", "american", "british")
DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz"


def read_package(name: str, files: Iterable[str]) -> dict[str, str]:
    """The text of some files of an npm package."""
    with tempfile.TemporaryDirectory() as folder:
        command = ["npm", "pack", "--silent", "--ignore-scripts", name, "--pack-destination", folder]
        subprocess.run(command, check=True, stdout=subprocess.DEVNULL)
        archive = next(Path(folder).glob("*.tgz")).read_bytes()
    texts = {}
    with tarfile.open(fileobj=io.BytesIO(archive)) as package:
        for file in files:
            member = package.extractfile(f"package/{file}")
            assert member is not None
            texts[file] = member.read().decode("utf-8")
    return texts


def read_words() -> dict[int, set[str]]:
    files = {f"{variant}-words-{size}.json": size for size in COMMON_SIZES + OTHER_SIZES for variant in VARIANTS}
    words: dict[int, set[str]] = {size: set() for size in COMMON_SIZES + OTHER_SIZES}
    for file, text in read_package(WORDS_PACKAGE, files).items():
        words[files[file]].update(json.loads(text))
    return words


def read_names() -> set[str]:
    entries = "\n".join(read_package(name, ["index.dic"])["index.dic"] for name in NAMES_PACKAGES)
    names = (line.split("/")[0].strip() for line in entries.splitlines())
    return {name.lower() for name in names if NAME.fullmatch(name)}


def pack(words: set[str]) -> str:
    lines = []
    before = ""
    for word in sorted(words):
        shared = 0
        while shared < min(len(before), len(word), len(DIGITS) - 1) and before[shared] == word[shared]:
            shared += 1
        lines.append(DIGITS[shared] + word[shared:])
        before = word
    return "\n".join(lines)


def main() -> None:
    words = read_words()
    terms = {line.strip() for line in TERMS.read_text(encoding="utf-8").splitlines() if line.strip()}
    common = set().union(*(words[size] for size in COMMON_SIZES))
    others = (set().union(*(words[size] for size in OTHER_SIZES)) | terms) - common
    names = read_names() - common - others
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("\n\n".join(pack(block) for block in (common, others, names)) + "\n", encoding="utf-8")
    print(f"{OUT.relative_to(ROOT)}: {len(common)} common words, {len(others)} others, {len(names)} names")


if __name__ == "__main__":
    main()
