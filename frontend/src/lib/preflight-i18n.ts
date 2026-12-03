import type { PreflightRuleId, PreflightSeverity } from "@/lib/api/preflight-api";
import type { UiLanguage } from "@/lib/locale-store";
import type { PreflightSuppressionReason } from "@/lib/preflight-panel";

export type PreflightRuleCopy = { title: string; hint: string };

// Mirrors `PreflightGroup` / `RequiredStatement` in src/models/preflight_schemas.py — small, fixed
// literal unions, kept local (not imported from preflight-api.ts, which only mirrors rule ids) so
// group/statement labels have somewhere typed to live.
export type PreflightGroupId =
  "crossref" | "bib" | "statement" | "format" | "anon" | "length" | "report" | "writing";
export type ReportingGuidelineId = "consort" | "prisma" | "arrive" | "strobe" | "care" | "tripod";
export type RequiredStatementId =
  "data_availability" | "ethics" | "coi" | "funding" | "author_contributions";

export type PreflightCopy = {
  tab: string;
  run: string;
  running: string;
  // Shown only before the first run of a session — must never be confused with `clean` (an
  // actual clean result). Nothing has been checked yet, so nothing can be said to be fine.
  beforeRun: string;
  // A clean report: no findings. Spec requirement, not a nicety — must read as a mechanical
  // check, never as a guarantee the venue will accept the paper.
  clean: string;
  // The word count is an estimate; every venue counts differently. Must never imply the number
  // shown is what the venue will actually measure.
  approximate: string;
  goToLine: string;
  severity: Record<PreflightSeverity, string>;
  // A group skipped because it was never declared for this run (anon without double-blind,
  // length without a word limit) — must never read as "this group passed". Generic fallback;
  // `skippedReason` below gives the specific "why" for the two groups that can actually skip.
  skippedGroup: string;
  // Short section heading above the skipped-group list (rendered as an uppercase micro-heading,
  // so it must stay short — the sentence-length copy belongs in `skippedGroup`/`skippedReason`,
  // not here, or it would read as a sentence shouting in small caps).
  skippedGroupHeading: string;
  // Short section heading above the suppressed-rule list — see `skippedGroupHeading`'s note on
  // why this must stay short rather than being a full sentence.
  suppressedRuleHeading: string;
  // Why a specific suppressed rule was turned off, one full sentence per
  // `PreflightSuppressionReason` (mirrors runner.py's suppression sets exactly — see
  // `preflightSuppressionReason` and `preflightCrossFileCauses` in preflight-panel.ts). Each
  // reason gets its own sentence so a reader is never left to guess between candidate causes at
  // once — including the two cross-file causes, which suppress the identical rule ids but are NOT
  // the same event: `unresolved_includes` is a file that is missing, `unexamined_files` is a file
  // that is right there and was never read.
  suppressedReason: Record<PreflightSuppressionReason, string>;
  // report.no_content: the draft is still empty or a bare template, so every group was skipped
  // for that reason rather than because it was not declared. Distinct message on purpose — see
  // the module docstring in src/services/preflight/runner.py's "no-content path".
  noContent: string;
  // design §7 / spec's "Để sau" risk: a fresh-from-template draft is almost entirely placeholder
  // text, so a plain run would bury the author under findings about a document they have not
  // written yet. Shown instead of (not in place of the ability to run) the findings list.
  placeholderTemplate: string;
  profile: {
    title: string;
    doubleBlindLabel: string;
    doubleBlindHint: string;
    wordLimitLabel: string;
    wordLimitHint: string;
    statementsLabel: string;
    statementsHint: string;
    pageLimitLabel: string;
    pageLimitHint: string;
    guidelineLabel: string;
    guidelineHint: string;
    guidelineNone: string;
  };
  // "Pages counted from the last compiled PDF: {n}" / no PDF yet.
  pageCountFromPdf: (pages: number) => string;
  pageCountUnavailable: string;
  // Link text to the official checklist, shown under report.* findings.
  checklistLink: string;
  reportingGuidelineLabel: Record<ReportingGuidelineId, string>;
  // The Preflight summary inside the Export dialog.
  exportSection: {
    eyebrow: string;
    title: string;
    description: string;
    notRun: string;
    clean: string;
    noContent: string;
    run: string;
    rerun: string;
    open: string;
  };
  requiredStatementLabel: Record<RequiredStatementId, string>;
  groupLabel: Record<PreflightGroupId, string>;
  // Only "anon", "length" and "report" are ever conditionally skipped (spec §3.5/§3.6 and the §8
  // reporting-guideline follow-up); every other group always runs, so this record deliberately
  // has no entries for them.
  skippedReason: Record<"anon" | "length" | "report", string>;
  rules: Record<PreflightRuleId, PreflightRuleCopy>;
};

const COPY: Record<UiLanguage, PreflightCopy> = {
  en: {
    tab: "Preflight",
    run: "Run preflight check",
    running: "Running preflight check…",
    beforeRun: "Nothing checked yet — declare your submission profile above, then run the check.",
    clean:
      "No issues found. This is a mechanical check, not a guarantee of acceptance — always read your venue's call for papers too.",
    approximate:
      "This word count is only an estimate — every venue counts words differently, so it may not match the number your venue's own system reports.",
    goToLine: "Go to line",
    severity: {
      critical: "Critical",
      warning: "Warning",
      info: "Info",
    },
    skippedGroup: "Not checked — this group wasn't enabled for this submission.",
    skippedGroupHeading: "Not checked",
    suppressedRuleHeading: "Suppressed rules",
    suppressedReason: {
      unresolved_includes:
        "Turned off for this report — it depends on a \\input file that could not be found, so the result would not be reliable. Add the file to the project, or delete the \\input line asking for it, then run the check again.",
      unexamined_files:
        "Turned off for this report — your project has a .tex file that the main file never pulls in with \\input or \\include, so nothing read its labels or citations and the result would not be reliable. Either \\input it from the main file, or delete it if it is left over, then run the check again.",
      double_blind_conflict:
        "Turned off for this report — your venue wants this statement in the camera-ready version, not in a blinded submission, so requiring it here would be contradictory advice.",
    },
    noContent:
      "Nothing to check yet. The draft is still empty or just the template — every check was skipped for that reason, not because it was turned off.",
    placeholderTemplate:
      "This draft still reads like an unfinished template — mostly placeholder text and TODOs, not written content yet. You can still run the check, but most findings would just point back at things you haven't written. Consider filling in the draft first.",
    profile: {
      title: "Submission profile",
      doubleBlindLabel: "Double-blind submission",
      doubleBlindHint:
        "Turn this on if your venue requires an anonymous submission — it enables checks for author names, emails, affiliations, and other identity leaks.",
      wordLimitLabel: "Word limit (optional)",
      wordLimitHint:
        "Enter your venue's word limit to flag an estimated overrun. Leave blank to skip the length check.",
      statementsLabel: "Required statements",
      statementsHint:
        "Choose which statements your venue requires, so only those are flagged when missing.",
      pageLimitLabel: "Page limit (optional)",
      pageLimitHint:
        "Enter your venue's page limit. It is checked against the page count of the last compiled PDF, so compile before running the check.",
      guidelineLabel: "Reporting guideline (optional)",
      guidelineHint:
        "Pick the guideline your study design follows to check that its key items are mentioned. This is a keyword check, not a full checklist audit.",
      guidelineNone: "None",
    },
    pageCountFromPdf: (pages) =>
      `Page count from the last compiled PDF: ${pages}. Compile again if you edited since then.`,
    pageCountUnavailable:
      "No compiled PDF yet, so the page limit cannot be checked. Compile first.",
    checklistLink: "Open the official checklist",
    exportSection: {
      eyebrow: "Before you submit",
      title: "Submission preflight",
      description:
        "Mechanical checks behind most desk rejections: broken references, missing statements, identity leaks, length.",
      notRun: "Not run for this draft yet.",
      clean: "No issues found in the last run.",
      noContent: "The draft is still empty or just the template.",
      run: "Run preflight",
      rerun: "Run again",
      open: "Open details",
    },
    reportingGuidelineLabel: {
      consort: "CONSORT (randomised trials)",
      prisma: "PRISMA 2020 (systematic reviews)",
      arrive: "ARRIVE 2.0 (animal research)",
      strobe: "STROBE (observational studies)",
      care: "CARE (case reports)",
      tripod: "TRIPOD (prediction models)",
    },
    requiredStatementLabel: {
      data_availability: "Data availability",
      ethics: "Ethics / IRB approval",
      coi: "Conflict of interest",
      funding: "Funding",
      author_contributions: "Author contributions",
    },
    groupLabel: {
      crossref: "Cross-references",
      bib: "Bibliography",
      statement: "Required statements",
      format: "Formatting",
      anon: "Anonymity",
      length: "Length",
      report: "Reporting guideline",
      writing: "Writing",
    },
    skippedReason: {
      anon: "Not checked — declare this as a double-blind submission above to enable identity-leak checks.",
      length: "Not checked — enter a word or page limit above to enable the length check.",
      report:
        "Not checked — pick a reporting guideline above (CONSORT, PRISMA or ARRIVE) to check its key items.",
    },
    rules: {
      "crossref.undefined_ref": {
        title: "Undefined reference",
        hint: 'A \\ref, \\eqref, or similar points to a label that is never defined anywhere in the source. Readers (and LaTeX) will see "??" where this should resolve.',
      },
      "crossref.float_without_label": {
        title: "Figure or table missing a label",
        hint: "This figure or table environment has no \\label, so it cannot be cross-referenced from the text with \\ref.",
      },
      "crossref.unused_label": {
        title: "Label never referenced",
        hint: "This label is defined but no \\ref in the document points to it — likely harmless, but worth a check.",
      },
      "crossref.duplicate_label": {
        title: "Duplicate label",
        hint: "The same label is defined more than once. Every \\ref to it will resolve to whichever definition LaTeX saw last, silently pointing at the wrong figure, table, or equation.",
      },
      "bib.cite_key_missing": {
        title: "Citation key not in the bibliography",
        hint: 'A \\cite points to a key that does not exist in your .bib file. This reference will render as "?" and the paper may be flagged for a broken citation.',
      },
      "bib.duplicate_entry": {
        title: "Duplicate bibliography entry",
        hint: "This citation key is defined more than once in the bibliography. BibTeX will silently keep only one version, which may not be the one you meant to cite.",
      },
      "bib.missing_required_field": {
        title: "Bibliography entry missing a required field",
        hint: "This entry's type requires a field (such as journal, year, or booktitle) that is not set. Many venues reject references with incomplete metadata.",
      },
      "bib.missing_doi": {
        title: "Reference has no DOI",
        hint: "This entry has no doi field. Many venues now expect one where it exists — add it if the source has one.",
      },
      "bib.uncited_entry": {
        title: "Bibliography entry never cited",
        hint: "This entry is in your bibliography but no \\cite in the manuscript uses it. Remove it or cite it.",
      },
      "bib.doi_malformed": {
        title: "DOI looks malformed",
        hint: "This entry's doi field does not have the shape of a DOI (10.xxxx/…). It will not resolve — copy the DOI again from the publisher's page.",
      },
      "statement.data_availability_missing": {
        title: "Data availability statement missing",
        hint: "No data availability statement was found. Most venues now require one explaining where the underlying data can be accessed.",
      },
      "statement.ethics_missing": {
        title: "Ethics statement missing",
        hint: "No ethics declaration was found (e.g. IRB approval, informed consent, animal welfare). Check your venue's requirements before submitting.",
      },
      "statement.coi_missing": {
        title: "Conflict-of-interest statement missing",
        hint: "No conflict-of-interest (competing interests) statement was found. Most venues require one even when there is nothing to disclose.",
      },
      "statement.funding_missing": {
        title: "Funding statement missing",
        hint: "No funding or financial support statement was found. Add one if this work received any funding.",
      },
      "statement.author_contributions_missing": {
        title: "Author contributions statement missing",
        hint: "No author contributions statement was found. Many journals require one describing each author's role (e.g. the CRediT taxonomy).",
      },
      "format.compressed_leading": {
        title: "Line spacing compressed below normal",
        hint: "The source overrides line spacing to something tighter than the template default — a common way to sneak extra content past a page limit. Reviewers and editors check for this, and some venues treat it as a formatting violation.",
      },
      "format.margin_override": {
        title: "Page margins overridden",
        hint: "The source changes the page margins away from the template's defaults — often used to fit more text per page. Check this is allowed by your venue.",
      },
      "format.large_negative_vspace": {
        title: "Large negative vertical space",
        hint: "A large negative \\vspace pulls content upward, shrinking a gap the template normally leaves — another common way to squeeze in extra content.",
      },
      "format.font_size_override": {
        title: "Font size overridden",
        hint: "The source sets a font size smaller than the template's default — another way text can be squeezed past a page or word limit.",
      },
      "anon.author_populated": {
        title: "Author names are visible",
        hint: "The \\author command still contains names. A double-blind submission must not reveal author identity.",
      },
      "anon.affiliation_populated": {
        title: "Author affiliation is visible",
        hint: "An institutional affiliation is still present in the source. This can identify the authors even when names are removed.",
      },
      "anon.email_present": {
        title: "Email address found",
        hint: "An email address appears in the source. Emails almost always identify an author or their institution — remove it for double-blind review.",
      },
      "anon.orcid_present": {
        title: "ORCID identifier found",
        hint: "An ORCID iD is present. It links directly to a named researcher profile and should be removed for double-blind review.",
      },
      "anon.thanks_present": {
        title: "Author footnote (\\thanks) found",
        hint: "A \\thanks footnote is present — these commonly carry funding or contact details tied to a specific author and can break anonymity.",
      },
      "anon.acknowledgements_present": {
        title: "Acknowledgements section found",
        hint: "An acknowledgements section is present. It often names people, labs, or grants that can identify the authors — save it for the camera-ready version.",
      },
      "anon.funding_identifiers": {
        title: "Funding or grant identifier found",
        hint: "A grant number or funder name appears in the text. These can be looked up and traced back to the authors' lab.",
      },
      "anon.self_reference": {
        title: "Possible self-identifying reference",
        hint: 'A phrase like "our previous work" next to a citation can point reviewers straight to the authors — consider rephrasing in the third person for review.',
      },
      "anon.repository_link": {
        title: "Non-anonymous repository link",
        hint: "A code or data link points to a repository under a named account or organisation. Use an anonymized mirror (e.g. anonymous.4open.science) for review.",
      },
      "anon.pdf_metadata_identity": {
        title: "Identity in the PDF's document properties",
        hint: "The compiled PDF's metadata (shown in any viewer's Document Properties) names an author or contains an email/ORCID. Remove pdfauthor / pdfusetitle from \\hypersetup for the blinded version.",
      },
      "length.over_limit": {
        title: "Over the word limit",
        hint: "The estimated word count exceeds the limit you set for this submission.",
      },
      "length.near_limit": {
        title: "Close to the word limit",
        hint: "The estimated word count is close to the limit you set — leave some room in case the final count runs a little higher.",
      },
      "length.page_over_limit": {
        title: "Over the page limit",
        hint: "The last compiled PDF has more pages than the limit you set for this submission.",
      },
      "length.page_count_unknown": {
        title: "Page count not available",
        hint: "You set a page limit, but there is no compiled PDF to count pages from yet. Compile the document, then run the check again.",
      },
      "report.trial_registration_missing": {
        title: "Trial registration not found",
        hint: "No trial registry or registration number (e.g. ClinicalTrials.gov NCT…, ISRCTN…) was found. CONSORT and most medical journals require it.",
      },
      "report.flow_diagram_missing": {
        title: "Flow diagram not found",
        hint: "No participant/study flow diagram was mentioned. CONSORT and PRISMA both expect one showing how many were screened, included and analysed.",
      },
      "report.randomisation_missing": {
        title: "Randomisation method not described",
        hint: "Nothing describes how allocation was randomised (sequence generation, allocation concealment). Say how groups were assigned.",
      },
      "report.blinding_missing": {
        title: "Blinding not described",
        hint: "Nothing says who was blinded (or that the study was open-label). State it explicitly, even when blinding was not possible.",
      },
      "report.sample_size_missing": {
        title: "Sample size justification not found",
        hint: "No sample size or power calculation was found. Explain how the number of participants or animals was decided.",
      },
      "report.protocol_registration_missing": {
        title: "Review protocol registration not found",
        hint: "No registered protocol (e.g. PROSPERO CRD…, OSF) was found. PRISMA asks where the protocol can be accessed, or to say it was not registered.",
      },
      "report.search_strategy_missing": {
        title: "Search strategy not found",
        hint: "No databases or search strategy were mentioned. PRISMA expects every source searched and the full search for at least one database.",
      },
      "report.risk_of_bias_missing": {
        title: "Risk-of-bias assessment not found",
        hint: "No risk-of-bias or quality assessment (e.g. RoB 2, ROBINS-I, Newcastle–Ottawa) was mentioned.",
      },
      "report.eligibility_criteria_missing": {
        title: "Eligibility criteria not found",
        hint: "No inclusion/exclusion criteria were found. State which studies, participants or animals were included and why others were excluded.",
      },
      "report.study_design_missing": {
        title: "Study design not named",
        hint: "Say which observational design this is (cohort, case-control or cross-sectional), ideally in the title or abstract. STROBE item 1 and 4.",
      },
      "report.setting_dates_missing": {
        title: "Setting and dates not found",
        hint: "No place or period of recruitment, exposure or follow-up was found. STROBE asks for the setting, locations and relevant dates.",
      },
      "report.confounding_missing": {
        title: "Confounding not addressed",
        hint: "Nothing mentions confounders or an adjusted analysis. Say which variables were adjusted for, and how.",
      },
      "report.missing_data_missing": {
        title: "Missing data not addressed",
        hint: "Nothing says how missing data were handled (complete-case, imputation) or that there were none.",
      },
      "report.patient_consent_missing": {
        title: "Patient consent not found",
        hint: "No informed consent for publication was found. CARE and most journals require it for a case report.",
      },
      "report.timeline_missing": {
        title: "Timeline not found",
        hint: "No timeline of the case was found. CARE asks for the history and course in time order, often as a table or figure.",
      },
      "report.follow_up_missing": {
        title: "Follow-up and outcome not found",
        hint: "Nothing describes the follow-up or the outcome of the case.",
      },
      "report.patient_perspective_missing": {
        title: "Patient perspective not found",
        hint: "CARE suggests the patient's own view of the care they received, where it can be shared.",
      },
      "report.model_validation_missing": {
        title: "Model validation not described",
        hint: "No internal or external validation (cross-validation, bootstrap, a test set) was found. TRIPOD requires it.",
      },
      "report.discrimination_missing": {
        title: "Discrimination not reported",
        hint: "No C-statistic or AUC was found. TRIPOD asks for discrimination with a confidence interval.",
      },
      "report.calibration_missing": {
        title: "Calibration not reported",
        hint: "No calibration (plot, slope, calibration-in-the-large) was found. Discrimination alone does not show predictions can be trusted.",
      },
      "report.animal_details_missing": {
        title: "Animal details may be incomplete",
        hint: "No strain, sex or age of the animals was found. ARRIVE asks for species, strain/substrain, sex, age and weight.",
      },
      "writing.acronym_undefined": {
        title: "Acronym never spelled out",
        hint: 'This acronym is used several times but never introduced as "Long Form (ABC)". Spell it out at first use in the body.',
      },
      "writing.acronym_used_before_definition": {
        title: "Acronym used before it is spelled out",
        hint: "This acronym appears before the place where it is introduced. Move the spelled-out form to its first use.",
      },
      "writing.acronym_redefined": {
        title: "Acronym spelled out more than once",
        hint: "This acronym is introduced more than once in the body. Keep the first definition and use the short form afterwards (the abstract may define it separately).",
      },
      "writing.repeated_word": {
        title: "Word repeated",
        hint: "The same word appears twice in a row, often across a line break. Delete one of them.",
      },
      "writing.straight_quotes": {
        title: "Straight double quotes",
        hint: "LaTeX prints \" as a closing quote on both sides. Write ``text'' (two backticks, two apostrophes) or use \\enquote{text} from csquotes.",
      },
      "writing.missing_tie": {
        title: "Space before \\ref",
        hint: 'With a plain space, "Figure" can end one line and its number start the next. Use a tie: Figure~\\ref{…}.',
      },
      "writing.long_sentence": {
        title: "Very long sentence",
        hint: "This sentence has more than 50 words (count shown). Reviewers read long sentences as unclear; consider splitting it.",
      },
      "writing.contraction": {
        title: "Contractions",
        hint: "Most journals ask for full forms in formal writing: do not, it is, they have. The first one is shown.",
      },
    },
  },
  vi: {
    tab: "Trước khi nộp",
    run: "Chạy kiểm tra trước khi nộp",
    running: "Đang kiểm tra…",
    beforeRun: "Chưa kiểm tra gì — hãy khai báo hồ sơ nộp bài ở trên rồi chạy kiểm tra.",
    clean:
      "Không phát hiện vấn đề nào. Đây là kiểm tra tự động, không phải lời cam kết bài sẽ được chấp nhận — hãy luôn đọc kỹ thông báo mời bài (call for papers) của tạp chí/hội nghị.",
    approximate:
      "Số từ này chỉ là ước tính — mỗi tạp chí/hội nghị tính số từ theo cách khác nhau, nên có thể không khớp với số liệu mà hệ thống của họ đưa ra.",
    goToLine: "Tới dòng",
    severity: {
      critical: "Nghiêm trọng",
      warning: "Cảnh báo",
      info: "Gợi ý",
    },
    skippedGroup: "Chưa kiểm tra — nhóm này chưa được bật cho lần nộp này.",
    skippedGroupHeading: "Chưa kiểm tra",
    suppressedRuleHeading: "Quy tắc đã tắt",
    suppressedReason: {
      unresolved_includes:
        "Đã tắt cho báo cáo này — mục này phụ thuộc vào một tệp \\input chưa tìm thấy, nên kết quả sẽ không đáng tin cậy. Hãy thêm tệp đó vào dự án, hoặc xoá dòng \\input đang gọi nó, rồi kiểm tra lại.",
      unexamined_files:
        "Đã tắt cho báo cáo này — trong dự án có tệp .tex mà tệp chính không nạp qua \\input hay \\include, nên chưa có gì đọc các nhãn và trích dẫn trong đó, kết quả sẽ không đáng tin cậy. Hãy \\input tệp đó từ tệp chính, hoặc xoá nó nếu là tệp còn sót lại, rồi kiểm tra lại.",
      double_blind_conflict:
        "Đã tắt cho báo cáo này — tạp chí/hội nghị muốn tuyên bố này xuất hiện ở bản camera-ready, không phải ở bài nộp phản biện kín, nên yêu cầu tuyên bố này ở đây sẽ là lời khuyên mâu thuẫn.",
    },
    noContent:
      "Chưa có gì để kiểm tra. Bản thảo vẫn còn trống hoặc mới chỉ là mẫu — mọi mục kiểm tra bị bỏ qua vì lý do này, không phải vì bị tắt.",
    placeholderTemplate:
      "Bản thảo này vẫn giống một mẫu chưa hoàn thiện — phần lớn là chỗ trống và ghi chú TODO, chưa có nội dung thật. Bạn vẫn có thể chạy kiểm tra, nhưng hầu hết kết quả sẽ chỉ nhắc lại những phần bạn chưa viết. Nên hoàn thiện bản thảo trước.",
    profile: {
      title: "Hồ sơ nộp bài",
      doubleBlindLabel: "Nộp bài phản biện kín (double-blind)",
      doubleBlindHint:
        "Bật nếu tạp chí/hội nghị yêu cầu nộp bài ẩn danh — sẽ kích hoạt các kiểm tra về tên tác giả, email, đơn vị công tác và các dấu hiệu để lộ danh tính khác.",
      wordLimitLabel: "Giới hạn số từ (không bắt buộc)",
      wordLimitHint:
        "Nhập giới hạn số từ của tạp chí/hội nghị để cảnh báo khi vượt quá ước tính. Để trống nếu muốn bỏ qua kiểm tra độ dài.",
      statementsLabel: "Các tuyên bố bắt buộc",
      statementsHint:
        "Chọn những tuyên bố mà tạp chí/hội nghị của bạn yêu cầu, để chỉ những mục đó được cảnh báo khi thiếu.",
      pageLimitLabel: "Giới hạn số trang (không bắt buộc)",
      pageLimitHint:
        "Nhập giới hạn số trang của tạp chí/hội nghị. Số trang được đếm từ bản PDF biên dịch gần nhất, nên hãy biên dịch trước khi chạy kiểm tra.",
      guidelineLabel: "Chuẩn báo cáo (không bắt buộc)",
      guidelineHint:
        "Chọn chuẩn báo cáo theo thiết kế nghiên cứu để kiểm tra các mục chính đã được nhắc tới. Đây là kiểm tra theo từ khóa, không thay cho việc rà soát đầy đủ checklist.",
      guidelineNone: "Không",
    },
    pageCountFromPdf: (pages) =>
      `Số trang đếm từ bản PDF biên dịch gần nhất: ${pages}. Hãy biên dịch lại nếu bạn đã sửa sau đó.`,
    pageCountUnavailable:
      "Chưa có bản PDF biên dịch nên chưa kiểm tra được giới hạn số trang. Hãy biên dịch trước.",
    checklistLink: "Mở checklist chính thức",
    exportSection: {
      eyebrow: "Trước khi nộp",
      title: "Kiểm tra trước khi nộp",
      description:
        "Các kiểm tra tự động cho những lỗi hay khiến bài bị từ chối ngay: tham chiếu hỏng, thiếu tuyên bố, lộ danh tính, độ dài.",
      notRun: "Chưa chạy cho bản thảo này.",
      clean: "Lần chạy gần nhất không phát hiện vấn đề nào.",
      noContent: "Bản thảo vẫn còn trống hoặc mới chỉ là mẫu.",
      run: "Chạy kiểm tra",
      rerun: "Chạy lại",
      open: "Xem chi tiết",
    },
    reportingGuidelineLabel: {
      consort: "CONSORT (thử nghiệm ngẫu nhiên)",
      prisma: "PRISMA 2020 (tổng quan hệ thống)",
      arrive: "ARRIVE 2.0 (nghiên cứu trên động vật)",
      strobe: "STROBE (nghiên cứu quan sát)",
      care: "CARE (báo cáo ca bệnh)",
      tripod: "TRIPOD (mô hình dự báo)",
    },
    requiredStatementLabel: {
      data_availability: "Khả năng truy cập dữ liệu",
      ethics: "Đạo đức nghiên cứu / phê duyệt IRB",
      coi: "Xung đột lợi ích",
      funding: "Nguồn tài trợ",
      author_contributions: "Vai trò các tác giả",
    },
    groupLabel: {
      crossref: "Tham chiếu chéo",
      bib: "Tài liệu tham khảo",
      statement: "Tuyên bố bắt buộc",
      format: "Định dạng",
      anon: "Ẩn danh",
      length: "Độ dài",
      report: "Chuẩn báo cáo",
      writing: "Văn phong",
    },
    skippedReason: {
      anon: "Chưa kiểm tra — hãy khai báo đây là bài nộp phản biện kín ở trên để bật kiểm tra lộ danh tính.",
      length:
        "Chưa kiểm tra — hãy nhập giới hạn số từ hoặc số trang ở trên để bật kiểm tra độ dài.",
      report:
        "Chưa kiểm tra — hãy chọn chuẩn báo cáo ở trên (CONSORT, PRISMA hoặc ARRIVE) để kiểm tra các mục chính.",
    },
    rules: {
      "crossref.undefined_ref": {
        title: "Tham chiếu không xác định",
        hint: 'Một lệnh \\ref, \\eqref... trỏ tới một label không được định nghĩa ở bất kỳ đâu trong mã nguồn. Người đọc (và LaTeX) sẽ thấy dấu "??" ở vị trí này.',
      },
      "crossref.float_without_label": {
        title: "Hình hoặc bảng chưa có label",
        hint: "Môi trường hình/bảng này chưa có \\label, nên không thể được trích dẫn chéo bằng \\ref từ phần văn bản.",
      },
      "crossref.unused_label": {
        title: "Label không được tham chiếu",
        hint: "Label này đã được định nghĩa nhưng không có \\ref nào trong bài trỏ tới — thường không nghiêm trọng, nhưng nên kiểm tra lại.",
      },
      "crossref.duplicate_label": {
        title: "Label bị trùng",
        hint: "Label này được định nghĩa nhiều hơn một lần. Mọi \\ref tới nó sẽ trỏ về lần định nghĩa cuối cùng mà LaTeX đọc được, có thể âm thầm chỉ sai hình, bảng hoặc công thức.",
      },
      "bib.cite_key_missing": {
        title: "Khóa trích dẫn không có trong thư mục tài liệu",
        hint: 'Một lệnh \\cite trỏ tới khóa không tồn tại trong file .bib. Trích dẫn này sẽ hiện dấu "?" và bài báo có thể bị đánh dấu vì trích dẫn lỗi.',
      },
      "bib.duplicate_entry": {
        title: "Mục tài liệu tham khảo bị trùng",
        hint: "Khóa trích dẫn này được khai báo nhiều hơn một lần trong thư mục tài liệu. BibTeX sẽ âm thầm chỉ giữ lại một bản, có thể không phải bản bạn muốn dùng.",
      },
      "bib.missing_required_field": {
        title: "Mục tài liệu thiếu trường bắt buộc",
        hint: "Loại mục này cần một trường bắt buộc (như journal, year hoặc booktitle) nhưng chưa được khai báo. Nhiều tạp chí từ chối tài liệu tham khảo thiếu thông tin.",
      },
      "bib.missing_doi": {
        title: "Tài liệu tham khảo chưa có DOI",
        hint: "Mục này chưa có trường doi. Nhiều tạp chí hiện yêu cầu DOI nếu nguồn có — hãy bổ sung nếu có.",
      },
      "bib.uncited_entry": {
        title: "Tài liệu tham khảo không được trích dẫn",
        hint: "Mục này có trong thư mục tài liệu nhưng không có \\cite nào trong bản thảo sử dụng nó. Hãy xóa hoặc trích dẫn nó.",
      },
      "bib.doi_malformed": {
        title: "DOI có vẻ sai định dạng",
        hint: "Trường doi của mục này không có dạng của một DOI (10.xxxx/…) nên sẽ không tra cứu được — hãy sao chép lại DOI từ trang của nhà xuất bản.",
      },
      "statement.data_availability_missing": {
        title: "Thiếu tuyên bố về khả năng truy cập dữ liệu",
        hint: "Không tìm thấy tuyên bố về khả năng truy cập dữ liệu. Hầu hết tạp chí hiện yêu cầu một đoạn giải thích nơi có thể truy cập dữ liệu gốc.",
      },
      "statement.ethics_missing": {
        title: "Thiếu tuyên bố đạo đức nghiên cứu",
        hint: "Không tìm thấy tuyên bố về đạo đức nghiên cứu (như phê duyệt IRB, sự đồng thuận tham gia, phúc lợi động vật). Hãy kiểm tra yêu cầu của tạp chí trước khi nộp bài.",
      },
      "statement.coi_missing": {
        title: "Thiếu tuyên bố xung đột lợi ích",
        hint: "Không tìm thấy tuyên bố về xung đột lợi ích (competing interests). Hầu hết tạp chí yêu cầu mục này dù không có gì cần công bố.",
      },
      "statement.funding_missing": {
        title: "Thiếu tuyên bố về nguồn tài trợ",
        hint: "Không tìm thấy tuyên bố về nguồn tài trợ. Hãy bổ sung nếu nghiên cứu này có nhận tài trợ.",
      },
      "statement.author_contributions_missing": {
        title: "Thiếu tuyên bố về vai trò các tác giả",
        hint: "Không tìm thấy tuyên bố mô tả vai trò/đóng góp của từng tác giả. Nhiều tạp chí yêu cầu mục này (ví dụ theo chuẩn CRediT).",
      },
      "format.compressed_leading": {
        title: "Giãn dòng bị thu hẹp bất thường",
        hint: "Mã nguồn ghi đè khoảng giãn dòng xuống thấp hơn mức mặc định của mẫu — một cách thường dùng để nhồi thêm nội dung vượt giới hạn số trang. Phản biện và biên tập viên thường kiểm tra việc này, và một số tạp chí coi đây là vi phạm định dạng.",
      },
      "format.margin_override": {
        title: "Lề trang bị thay đổi",
        hint: "Mã nguồn thay đổi lề trang khác với mặc định của mẫu — thường nhằm nhồi thêm nội dung trên mỗi trang. Hãy kiểm tra lại xem tạp chí có cho phép việc này.",
      },
      "format.large_negative_vspace": {
        title: "Khoảng cách dọc âm quá lớn",
        hint: "Một lệnh \\vspace âm lớn kéo nội dung lên trên, thu hẹp khoảng trống mà mẫu quy định — một cách khác thường dùng để nhồi thêm nội dung.",
      },
      "format.font_size_override": {
        title: "Cỡ chữ bị thay đổi",
        hint: "Mã nguồn đặt cỡ chữ nhỏ hơn mặc định của mẫu — một cách khác để nhồi thêm nội dung vượt giới hạn trang hoặc số từ.",
      },
      "anon.author_populated": {
        title: "Tên tác giả vẫn hiển thị",
        hint: "Lệnh \\author vẫn chứa tên tác giả. Bài nộp phản biện kín (double-blind) không được để lộ danh tính tác giả.",
      },
      "anon.affiliation_populated": {
        title: "Cơ quan/đơn vị công tác vẫn hiển thị",
        hint: "Thông tin cơ quan/đơn vị công tác vẫn còn trong mã nguồn. Điều này có thể để lộ danh tính tác giả dù đã xóa tên.",
      },
      "anon.email_present": {
        title: "Phát hiện địa chỉ email",
        hint: "Có địa chỉ email trong mã nguồn. Email hầu như luôn để lộ danh tính tác giả hoặc đơn vị công tác — hãy xóa để đảm bảo phản biện kín.",
      },
      "anon.orcid_present": {
        title: "Phát hiện mã ORCID",
        hint: "Có mã định danh ORCID trong bài. Mã này liên kết trực tiếp tới hồ sơ cá nhân của nhà nghiên cứu nên cần được xóa khi phản biện kín.",
      },
      "anon.thanks_present": {
        title: "Phát hiện chú thích tác giả (\\thanks)",
        hint: "Có chú thích \\thanks trong bài — loại chú thích này thường chứa thông tin tài trợ hoặc liên hệ gắn với một tác giả cụ thể, có thể làm lộ danh tính.",
      },
      "anon.acknowledgements_present": {
        title: "Phát hiện mục lời cảm ơn",
        hint: "Có mục lời cảm ơn trong bài. Mục này thường nêu tên người, phòng thí nghiệm hoặc đề tài tài trợ có thể để lộ danh tính tác giả — hãy để lại cho bản camera-ready.",
      },
      "anon.funding_identifiers": {
        title: "Phát hiện mã số tài trợ/đề tài",
        hint: "Có mã số đề tài hoặc tên đơn vị tài trợ xuất hiện trong văn bản. Những thông tin này có thể bị tra cứu và lần ra phòng thí nghiệm của tác giả.",
      },
      "anon.self_reference": {
        title: "Câu văn có thể tự để lộ danh tính",
        hint: 'Cụm từ như "công trình trước đây của chúng tôi" đi kèm một trích dẫn có thể giúp phản biện suy ra ngay tác giả — nên viết lại ở ngôi thứ ba khi nộp phản biện kín.',
      },
      "anon.repository_link": {
        title: "Liên kết mã nguồn/dữ liệu chưa được ẩn danh",
        hint: "Liên kết tới mã nguồn hoặc dữ liệu trỏ tới một tài khoản hoặc tổ chức có tên thật. Hãy dùng bản sao ẩn danh (ví dụ anonymous.4open.science) khi nộp phản biện kín.",
      },
      "anon.pdf_metadata_identity": {
        title: "Lộ danh tính trong thuộc tính tài liệu PDF",
        hint: "Metadata của bản PDF biên dịch (hiện trong mục Document Properties của mọi trình đọc) có tên tác giả hoặc chứa email/ORCID. Hãy bỏ pdfauthor / pdfusetitle khỏi \\hypersetup cho bản phản biện kín.",
      },
      "length.over_limit": {
        title: "Vượt quá giới hạn số từ",
        hint: "Số từ ước tính đã vượt quá giới hạn bạn đặt cho bài nộp này.",
      },
      "length.near_limit": {
        title: "Gần đạt giới hạn số từ",
        hint: "Số từ ước tính đang gần chạm giới hạn bạn đặt — nên để dư một chút phòng khi số từ cuối cùng cao hơn.",
      },
      "length.page_over_limit": {
        title: "Vượt quá giới hạn số trang",
        hint: "Bản PDF biên dịch gần nhất có nhiều trang hơn giới hạn bạn đặt cho bài nộp này.",
      },
      "length.page_count_unknown": {
        title: "Chưa đếm được số trang",
        hint: "Bạn đã đặt giới hạn số trang nhưng chưa có bản PDF biên dịch để đếm. Hãy biên dịch tài liệu rồi chạy lại kiểm tra.",
      },
      "report.trial_registration_missing": {
        title: "Không thấy thông tin đăng ký thử nghiệm",
        hint: "Không tìm thấy tên cơ sở đăng ký hoặc mã đăng ký thử nghiệm (ví dụ ClinicalTrials.gov NCT…, ISRCTN…). CONSORT và hầu hết tạp chí y khoa yêu cầu mục này.",
      },
      "report.flow_diagram_missing": {
        title: "Không thấy sơ đồ luồng",
        hint: "Không có nhắc tới sơ đồ luồng người tham gia/nghiên cứu. Cả CONSORT và PRISMA đều cần sơ đồ cho thấy số lượng được sàng lọc, đưa vào và phân tích.",
      },
      "report.randomisation_missing": {
        title: "Chưa mô tả cách phân bổ ngẫu nhiên",
        hint: "Không có mô tả cách phân bổ ngẫu nhiên (tạo chuỗi ngẫu nhiên, che giấu phân bổ). Hãy nói rõ các nhóm được phân như thế nào.",
      },
      "report.blinding_missing": {
        title: "Chưa mô tả việc làm mù",
        hint: "Không nói rõ ai được làm mù (hoặc nghiên cứu là nhãn mở). Hãy ghi rõ, kể cả khi không thể làm mù.",
      },
      "report.sample_size_missing": {
        title: "Không thấy cơ sở chọn cỡ mẫu",
        hint: "Không tìm thấy cỡ mẫu hoặc phép tính lực thống kê (power). Hãy giải thích vì sao chọn số người tham gia hoặc số động vật này.",
      },
      "report.protocol_registration_missing": {
        title: "Không thấy đăng ký đề cương tổng quan",
        hint: "Không tìm thấy đề cương đã đăng ký (ví dụ PROSPERO CRD…, OSF). PRISMA yêu cầu nêu nơi truy cập đề cương, hoặc nói rõ là chưa đăng ký.",
      },
      "report.search_strategy_missing": {
        title: "Không thấy chiến lược tìm kiếm",
        hint: "Không có nhắc tới cơ sở dữ liệu hay chiến lược tìm kiếm. PRISMA cần liệt kê mọi nguồn đã tìm và chuỗi tìm kiếm đầy đủ cho ít nhất một cơ sở dữ liệu.",
      },
      "report.risk_of_bias_missing": {
        title: "Không thấy đánh giá nguy cơ sai lệch",
        hint: "Không có nhắc tới đánh giá nguy cơ sai lệch hay chất lượng nghiên cứu (ví dụ RoB 2, ROBINS-I, Newcastle–Ottawa).",
      },
      "report.eligibility_criteria_missing": {
        title: "Không thấy tiêu chí lựa chọn",
        hint: "Không tìm thấy tiêu chí lựa chọn/loại trừ. Hãy nêu rõ nghiên cứu, người tham gia hoặc động vật nào được đưa vào và vì sao loại các trường hợp khác.",
      },
      "report.study_design_missing": {
        title: "Chưa nêu thiết kế nghiên cứu",
        hint: "Hãy nêu đây là thiết kế quan sát nào (thuần tập, bệnh chứng hay cắt ngang), tốt nhất ngay ở tiêu đề hoặc tóm tắt. Mục 1 và 4 của STROBE.",
      },
      "report.setting_dates_missing": {
        title: "Không thấy bối cảnh và thời gian",
        hint: "Không tìm thấy nơi và thời gian tuyển chọn, phơi nhiễm hoặc theo dõi. STROBE yêu cầu nêu bối cảnh, địa điểm và các mốc thời gian.",
      },
      "report.confounding_missing": {
        title: "Chưa xử lý yếu tố gây nhiễu",
        hint: "Không thấy nhắc tới yếu tố gây nhiễu hay phân tích hiệu chỉnh. Hãy nêu các biến được hiệu chỉnh và cách làm.",
      },
      "report.missing_data_missing": {
        title: "Chưa nêu cách xử lý dữ liệu thiếu",
        hint: "Không thấy nêu cách xử lý dữ liệu thiếu (loại bỏ, ước lượng thay thế) hoặc rằng không có dữ liệu thiếu.",
      },
      "report.patient_consent_missing": {
        title: "Không thấy đồng ý của bệnh nhân",
        hint: "Không tìm thấy sự đồng ý công bố của bệnh nhân. CARE và hầu hết tạp chí yêu cầu điều này với báo cáo ca bệnh.",
      },
      "report.timeline_missing": {
        title: "Không thấy dòng thời gian",
        hint: "Không tìm thấy dòng thời gian của ca bệnh. CARE yêu cầu trình bày bệnh sử và diễn tiến theo thứ tự thời gian, thường dưới dạng bảng hoặc hình.",
      },
      "report.follow_up_missing": {
        title: "Không thấy theo dõi và kết cục",
        hint: "Không thấy mô tả việc theo dõi hoặc kết cục của ca bệnh.",
      },
      "report.patient_perspective_missing": {
        title: "Không thấy góc nhìn của bệnh nhân",
        hint: "CARE khuyến khích nêu cảm nhận của chính bệnh nhân về quá trình điều trị, nếu có thể chia sẻ.",
      },
      "report.model_validation_missing": {
        title: "Chưa mô tả kiểm định mô hình",
        hint: "Không tìm thấy kiểm định nội hoặc ngoại (kiểm định chéo, bootstrap, tập kiểm định). TRIPOD yêu cầu điều này.",
      },
      "report.discrimination_missing": {
        title: "Chưa báo cáo khả năng phân biệt",
        hint: "Không tìm thấy C-statistic hay AUC. TRIPOD yêu cầu báo cáo khả năng phân biệt kèm khoảng tin cậy.",
      },
      "report.calibration_missing": {
        title: "Chưa báo cáo hiệu chuẩn",
        hint: "Không tìm thấy hiệu chuẩn (biểu đồ, độ dốc, calibration-in-the-large). Chỉ khả năng phân biệt chưa cho thấy dự báo đáng tin.",
      },
      "report.animal_details_missing": {
        title: "Thông tin về động vật có thể chưa đủ",
        hint: "Không tìm thấy chủng, giới tính hoặc tuổi của động vật. ARRIVE yêu cầu nêu loài, chủng/dòng, giới tính, tuổi và cân nặng.",
      },
      "writing.acronym_undefined": {
        title: "Từ viết tắt chưa được định nghĩa",
        hint: 'Từ viết tắt này được dùng nhiều lần nhưng chưa bao giờ được giới thiệu dạng "Tên đầy đủ (ABC)". Hãy viết đầy đủ ở lần dùng đầu tiên trong thân bài.',
      },
      "writing.acronym_used_before_definition": {
        title: "Từ viết tắt được dùng trước khi định nghĩa",
        hint: "Từ viết tắt này xuất hiện trước chỗ nó được giới thiệu. Hãy chuyển dạng viết đầy đủ lên lần dùng đầu tiên.",
      },
      "writing.acronym_redefined": {
        title: "Từ viết tắt được định nghĩa nhiều lần",
        hint: "Từ viết tắt này được giới thiệu nhiều hơn một lần trong thân bài. Giữ định nghĩa đầu tiên và dùng dạng viết tắt về sau (phần tóm tắt có thể định nghĩa riêng).",
      },
      "writing.repeated_word": {
        title: "Lặp từ",
        hint: "Cùng một từ xuất hiện hai lần liền nhau, thường ở chỗ xuống dòng. Hãy xóa một từ.",
      },
      "writing.straight_quotes": {
        title: "Ngoặc kép thẳng",
        hint: "LaTeX in \" thành dấu đóng ngoặc ở cả hai bên. Hãy viết ``text'' (hai dấu huyền ngược, hai dấu nháy đơn) hoặc dùng \\enquote{text} của csquotes.",
      },
      "writing.missing_tie": {
        title: "Dấu cách trước \\ref",
        hint: 'Với dấu cách thường, chữ "Figure" có thể nằm cuối dòng còn số của nó sang dòng sau. Dùng dấu nối: Figure~\\ref{…}.',
      },
      "writing.long_sentence": {
        title: "Câu quá dài",
        hint: "Câu này dài hơn 50 từ (số từ hiển thị bên cạnh). Người phản biện thường thấy câu dài khó hiểu; cân nhắc tách câu.",
      },
      "writing.contraction": {
        title: "Dạng viết rút gọn",
        hint: "Phần lớn tạp chí yêu cầu dạng đầy đủ trong văn viết trang trọng: do not, it is, they have. Hiển thị trường hợp đầu tiên.",
      },
    },
  },
};

export function preflightCopy(locale: UiLanguage): PreflightCopy {
  return COPY[locale];
}
