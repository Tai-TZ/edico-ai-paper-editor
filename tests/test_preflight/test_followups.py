"""Preflight §8 follow-ups: page limit, PDF metadata leak, malformed DOI, reporting guidelines."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from src.models.preflight_schemas import PreflightFile, PreflightPdfMetadata, PreflightProfile, PreflightRequest
from src.services.preflight.rules.bibliography import is_well_formed_doi
from src.services.preflight.rules.length import check_page_count
from src.services.preflight.rules.pdf_metadata import check_pdf_metadata
from src.services.preflight.rules.reporting import GUIDELINE_ITEMS, check_reporting
from src.services.preflight.runner import run_preflight
from src.services.preflight.source import build_source


def _req(doc="Text.\n", **kw):
    kw.setdefault("files", [PreflightFile(path="main.tex", content=doc)])
    return PreflightRequest(main_file="main.tex", **kw)


def _rules(report):
    return [f.rule for f in report.findings]


# --- page limit ---------------------------------------------------------------------------------


def test_page_count_over_limit():
    (finding,) = check_page_count(12, 10)
    assert finding.rule == "length.page_over_limit"
    assert (finding.symbol, finding.count) == ("10", 12)


def test_page_count_at_limit_is_clean():
    assert check_page_count(10, 10) == []


def test_unknown_page_count_is_said_not_silently_passed():
    (finding,) = check_page_count(None, 8)
    assert finding.rule == "length.page_count_unknown"


def test_page_limit_alone_runs_the_length_group():
    rep = run_preflight(_req(profile=PreflightProfile(page_limit=4), page_count=5))
    assert "length" not in rep.skipped
    assert "length.page_over_limit" in _rules(rep)
    # No word limit declared: the word-count rules stay quiet.
    assert not any(r in _rules(rep) for r in ("length.over_limit", "length.near_limit"))


def test_page_limit_is_bounded():
    with pytest.raises(ValidationError):
        PreflightProfile(page_limit=0)


# --- PDF metadata -------------------------------------------------------------------------------


def test_pdf_author_field_leaks_identity():
    (finding,) = check_pdf_metadata(PreflightPdfMetadata(author="Jane Doe; John Roe"))
    assert finding.rule == "anon.pdf_metadata_identity"
    assert finding.symbol == "author"
    assert finding.excerpt == "Jane Doe; John Roe"


@pytest.mark.parametrize("placeholder", ["", "  ", "Anonymous", "anonymous authors", "Ẩn danh"])
def test_placeholder_authors_are_fine(placeholder):
    assert check_pdf_metadata(PreflightPdfMetadata(author=placeholder)) == []


def test_email_or_orcid_in_other_fields():
    meta = PreflightPdfMetadata(subject="contact jane@uni.edu", keywords="0000-0002-1825-0097")
    assert [f.symbol for f in check_pdf_metadata(meta)] == ["subject", "keywords"]


def test_no_metadata_reports_nothing():
    assert check_pdf_metadata(None) == []


def test_pdf_metadata_only_checked_under_double_blind():
    meta = PreflightPdfMetadata(author="Jane Doe")
    assert "anon.pdf_metadata_identity" not in _rules(run_preflight(_req(pdf_metadata=meta)))
    blind = run_preflight(_req(profile=PreflightProfile(double_blind=True), pdf_metadata=meta))
    assert "anon.pdf_metadata_identity" in _rules(blind)


# --- DOI syntax ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "doi",
    ["10.1109/CVPR.2016.90", "https://doi.org/10.5555/3295222.3295349", "doi: 10.1000/xyz123", "10.1000.10/abc"],
)
def test_well_formed_dois(doi):
    assert is_well_formed_doi(doi)


@pytest.mark.parametrize("doi", ["CVPR.2016.90", "10.12/abc", "10.1109/ CVPR", "https://example.com/paper", "n/a"])
def test_malformed_dois(doi):
    assert not is_well_formed_doi(doi)


def test_malformed_doi_rule_fires_per_entry():
    bib = "@article{good, title={A}, doi={10.1000/ok}}\n@article{bad, title={B}, doi={see journal site}}\n"
    rep = run_preflight(_req("\\cite{good}\\cite{bad}\n", bib_content=bib))
    malformed = [f for f in rep.findings if f.rule == "bib.doi_malformed"]
    assert [(f.symbol, f.excerpt) for f in malformed] == [("bad", "see journal site")]
    assert malformed[0].severity == "warning"


# --- reporting guidelines -----------------------------------------------------------------------


def _src(text: str):
    return build_source("main.tex", {"main.tex": text})


def test_reporting_group_skipped_until_declared():
    assert "report" in run_preflight(_req()).skipped


@pytest.mark.parametrize("guideline", ["consort", "prisma", "arrive", "strobe", "care", "tripod"])
def test_empty_manuscript_misses_every_item(guideline):
    findings = check_reporting(_src("We did a study.\n"), guideline)
    assert [f.rule for f in findings] == list(GUIDELINE_ITEMS[guideline])
    assert all(f.symbol == guideline.upper() and f.line is None for f in findings)


def test_complete_consort_trial_is_clean():
    doc = (
        "The trial was registered at ClinicalTrials.gov (NCT01234567). "
        "A power analysis gave a sample size of 120. "
        "Participants were randomised 1:1 using computer-generated blocks; the trial was double-blind. "
        "Figure~\\ref{fig:flow} shows the CONSORT flow diagram.\n"
    )
    assert check_reporting(_src(doc), "consort") == []


def test_complete_prisma_review_is_clean():
    doc = (
        "The protocol was registered in PROSPERO (CRD42023123456). Inclusion criteria were adult cohorts. "
        "We searched PubMed, Embase and Scopus. Risk of bias was assessed with RoB 2. "
        "\\includegraphics{figures/prisma2020.pdf}\n"
    )
    assert check_reporting(_src(doc), "prisma") == []


def test_complete_arrive_study_is_clean():
    doc = (
        "Male C57BL/6J mice (8 weeks old) were used. Sample size was set by power calculation. "
        "Animals were excluded from the analysis if they lost >20\\% weight. Allocation was randomised "
        "and outcome assessors were blinded.\n"
    )
    assert check_reporting(_src(doc), "arrive") == []


def test_complete_strobe_study_is_clean():
    doc = (
        "This retrospective cohort study was conducted at two hospitals between January 2015 and December 2019. "
        "Inclusion criteria were adults with type 2 diabetes. The sample size was fixed by the registry. "
        "Hazard ratios were adjusted for age, sex and BMI. Missing data were handled by multiple imputation.\n"
    )
    assert check_reporting(_src(doc), "strobe") == []


def test_complete_care_report_is_clean():
    doc = (
        "Written informed consent for publication was obtained from the patient. On day 3 the fever resolved; "
        "a timeline is shown in Table 1. At the 6-month follow-up she was well. "
        "In her own words: 'I can walk again.'\n"
    )
    assert check_reporting(_src(doc), "care") == []


def test_complete_tripod_model_is_clean():
    doc = (
        "Eligibility criteria were adults admitted to the ICU. The sample size followed Riley et al. "
        "Missing values were imputed. The model was assessed with 10-fold cross-validation and external "
        "validation; the C-statistic was 0.81 and the calibration slope was 0.97.\n"
    )
    assert check_reporting(_src(doc), "tripod") == []


def test_vietnamese_strobe_terms_are_recognised():
    doc = (
        "Nghiên cứu cắt ngang thực hiện từ tháng 1/2020 đến tháng 12/2021. Tiêu chí lựa chọn: người lớn. "
        "Cỡ mẫu 400. Kết quả được hiệu chỉnh theo tuổi. Dữ liệu thiếu được loại bỏ.\n"
    )
    assert check_reporting(_src(doc), "strobe") == []


def test_tripod_without_calibration_is_flagged():
    doc = "Eligibility criteria: adults. Sample size 500. No missing data. External validation gave an AUC of 0.8.\n"
    assert {f.rule for f in check_reporting(_src(doc), "tripod")} == {"report.calibration_missing"}


def test_vietnamese_terms_are_recognised():
    doc = "Cỡ mẫu được tính trước. Bệnh nhân được phân bổ ngẫu nhiên và làm mù đôi. Sơ đồ CONSORT ở Hình 1.\n"
    missing = {f.rule for f in check_reporting(_src(doc), "consort")}
    assert missing == {"report.trial_registration_missing"}


def test_commented_out_text_does_not_count():
    doc = "% registered at ClinicalTrials.gov NCT01234567\nNo registration here.\n"
    assert "report.trial_registration_missing" in {f.rule for f in check_reporting(_src(doc), "consort")}


def test_lowercase_grade_is_not_the_grade_framework():
    doc = "Students in grade 5 were surveyed.\n"
    assert "report.risk_of_bias_missing" in {f.rule for f in check_reporting(_src(doc), "prisma")}


def test_unknown_guideline_rejected_by_schema():
    with pytest.raises(ValidationError):
        PreflightProfile(reporting_guideline="stard")


# --- regex cost on hostile input (CodeQL py/polynomial-redos) -----------------------------------


def test_hostile_metadata_is_checked_in_linear_time():
    import time

    meta = PreflightPdfMetadata(subject="+" * 2000, keywords="a." * 1000, author="anonymous" + " " * 1990)
    start = time.perf_counter()
    check_pdf_metadata(meta)
    assert time.perf_counter() - start < 0.5


def test_reporting_patterns_stay_fast_on_unclosed_paths():
    import time

    start = time.perf_counter()
    check_reporting(_src("\\includegraphics{" + "flow" * 20_000 + "\n"), "prisma")
    assert time.perf_counter() - start < 1.0


@pytest.mark.parametrize("guideline", ["strobe", "care", "tripod"])
def test_new_reporting_patterns_stay_fast_on_hostile_text(guideline):
    import time

    hostile = "between 2010 " * 4000 + "patient " * 4000 + "consent " * 4000 + "cohort " * 4000 + "day " * 4000
    start = time.perf_counter()
    check_reporting(_src(hostile + "\n"), guideline)
    assert time.perf_counter() - start < 1.0
