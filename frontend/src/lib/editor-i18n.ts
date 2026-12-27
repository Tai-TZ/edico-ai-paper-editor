import type { UiLanguage } from "@/lib/researcher-profile";
import type { LogicAuditScope } from "@/lib/logic-audit";
import type { SaveState } from "@/features/editor/state/useContentSaves";

export type EditorCopy = {
  masthead: {
    projects: string;
    profile: string;
    integrityGuard: string;
    integrityOn: string;
    integrityStrict: string;
    integrityRelaxed: string;
  };
  sidebar: {
    files: string;
    chats: string;
    fileTree: string;
    outline: string;
    mainBadge: string;
    aiDisclaimer: string;
    label: string;
    outlineEmpty: string;
    jumpToLine: (line: number) => string;
    uploadFiles: string;
    uploadFolder: string;
    importZip: string;
    emptyTree: string;
    fileActions: string;
    newChat: string;
    noChats: string;
    defaultChatTitle: string;
    renameChat: string;
    deleteChat: string;
    deleteChatConfirm: string;
  };
  assetPreview: {
    download: string;
    missing: string;
  };
  toolbar: {
    share: string;
    export: string;
    score: string;
    defense: string;
    tools: string;
    exportPdf: string;
    compileBeforeExport: string;
  };
  typing: {
    field: string;
    /** Read out by a screen reader. */
    leaveField: string;
    cannotStyle: string;
  };
  statusBar: {
    saveState: Record<SaveState, string>;
    saveNow: string;
    words: (n: number) => string;
    wordsHelp: string;
    lines: (n: number) => string;
    linesHelp: string;
    lineWrap: (on: boolean) => string;
    lineWrapHelp: (on: boolean) => string;
  };
  pdf: {
    compile: string;
    compiling: string;
    noPdfYet: string;
    pagesOf: (current: number, total: number) => string;
    readOnlyEmptyHint: string;
    fit: string;
    emptyHint: string;
    compilerAuto: string;
    log: string;
    findInPdf: string;
    search: string;
    searching: string;
    searchMatchOf: (current: number, total: number) => string;
    searchPrev: string;
    searchNext: string;
    engineUnavailable: string;
    engineMissingDev: string;
    engineChecking: string;
    compilerTitle: string;
    compileFailed: string;
    loadFailed: string;
    askDicoFix: string;
    /** SyncTeX: double-clicking the PDF jumps to the source line. */
    synctexIdle: string;
    synctexIdleTouch: string;
    synctexBusy: string;
    synctexJumped: (place: string) => string;
    synctexNoLine: string;
    synctexOutside: (file: string) => string;
    /** And the other way: from the line with the cursor to the PDF. */
    showCaret: string;
    jumpNoPdf: string;
    jumpNoCaret: string;
    jumpNotPrinted: string;
  };
  tools: {
    projectInfo: string;
    logicAudit: string;
    citations: string;
    versions: string;
    close: string;
    settings: string;
    autoCompile: string;
    autoCompileHint: string;
    researcherProfile: string;
    researcherProfileHint: string;
    open: string;
    darkMode: string;
    darkModeHint: string;
    summary: string;
    stats: {
      words: string;
      wordsInText: string;
      wordsInHeaders: string;
      wordsInCaptions: string;
      headers: string;
      figures: string;
      mathInlines: string;
      mathDisplayed: string;
    };
    citationVerification: string;
    verifyCitations: string;
    verifying: string;
    noTitleInBib: string;
    aiRevisionHistory: string;
    versionsHelp: string;
    revisionsHint: string;
    noRevisions: string;
    revisionAccepted: string;
    revisionRejected: string;
    revisionModified: string;
    revisionPending: string;
    charsVsOriginal: string;
    noCitationOnFile: string;
    noCitationsInManuscript: string;
    verifiedCitations: (verified: number, total: number) => string;
    citationVerifyError: string;
    structure: string;
    structureIntro: string;
    structureEmpty: string;
    structureJump: string;
    structureAskDico: string;
    structureApplyFix: string;
    structureInsertSkeleton: string;
    structureSkeletonTodo: (section: string) => string;
    structureSkeletonDescription: (section: string) => string;
    structureSkeletonNoAnchor: string;
    structureReorder: string;
    structureReorderDescription: (order: string) => string;
    structureAlreadyOrdered: string;
    referencesEditDescription: (style: string) => string;
    structureUnknownSection: string;
    citationAskDico: string;
    citationFixAll: string;
  };
  share: {
    title: string;
    description: string;
    viewOnlyHint: string;
    stableLinkHint: string;
    viewOnlyLink: string;
    copied: string;
    copyLink: string;
    disableHint: string;
    disableSharing: string;
    bulletPermanent: string;
    bulletLive: string;
    createLink: string;
    loadError: string;
    createError: string;
    disableError: string;
    copyError: string;
  };
  logicAudit: {
    intro: string;
    staleReport: string;
    partialReport: string;
    cancel: string;
    auditingInProgress: string;
    jumpToIssue: string;
    askDico: string;
    claimLabel: string;
    partialChatStopped: (count: number) => string;
    partialChatTimeout: (count: number) => string;
    scanQuick: string;
    scanQuickSubtitle: string;
    scanFull: string;
    scanFullSubtitle: (count: number) => string;
    hintQuickSelected: string;
    hintQuickFull: string;
    pickSections: string;
    selectAll: string;
    imradDefault: string;
    willScanParts: (count: number) => string;
    running: string;
    runQuick: string;
    runQuickFull: string;
    panelNote: string;
    sectionsSkipped: (count: number) => string;
    noIssues: string;
    severityCritical: string;
    severityWarning: string;
    severityInfo: string;
    crossSection: string;
    weak: string;
    engineUnavailable: string;
    sectionProgress: (completed: number, total: number) => string;
    panelLaunch: {
      displayQuick: string;
      displayQuickFull: string;
      messageFull: string;
      messageQuickSelected: string;
    };
  };
  llm: {
    paidBadge: string;
    paidChatPlaceholder: string;
    paidChatHint: string;
    provider: string;
    model: string;
    chooseProvider: string;
    chooseModel: string;
  };
  scoreGate: {
    title: string;
    description: string;
    totalScore: string;
    withAgent: string;
    heuristicOnly: string;
    compileErrorBanner: string;
    reviewSummary: string;
    note: string;
    staleWarning: string;
    criteria: string;
    footerLoading: string;
    footerCompileError: string;
    footerReady: string;
    downloadBtn: string;
    evaluating: string;
    errorTitle: string;
    dimStructure: string;
    dimCompleteness: string;
    dimCitations: string;
    dimLogic: string;
    gradeExcellent: string;
    gradeGood: string;
    gradeFair: string;
    gradeNeedsWork: string;
    gradeFailing: string;
    gradeEvaluating: string;
    hintLoading: string;
    gatePeerReviewNote: string;
    retryAudit: string;
    topIssues: string;
    templateBanner: string;
    jumpToSection: string;
    openCitations: string;
    auditAnimationLabel: string;
    auditPhrases: string[];
  };
  mobile: {
    files: string;
    editor: string;
    preview: string;
    tools: string;
    chats: string;
  };
  collab: {
    readOnly: { commenter: string; viewer: string };
  };
  selectionToolbar: {
    ariaLabel: string;
    line: (line: number) => string;
    lineRange: (start: number, end: number) => string;
    bold: string;
    italic: string;
    askSelection: string;
    askSelectionTitle: string;
    editSelection: string;
    editSelectionTitle: string;
    citeSelection: string;
    citeSelectionTitle: string;
    dismiss: string;
  };
  chatDock: {
    openChat: string;
    quickEditBanner: string;
    selectionLine: (line: number) => string;
    selectionLineRange: (start: number, end: number) => string;
    clearSelection: string;
    placeholderNoProvider: string;
    placeholderQuickEdit: string;
    placeholderSelection: string;
    placeholderDefault: string;
    hintEditScope: string;
    hintPendingEdits: string;
    llmHint: string;
    closeChat: string;
    collapseChat: string;
    resizeChat: string;
    emptySlashHint: (hints: string) => string;
    reasoningTitle: string;
    expandChat: string;
    stopProcessing: string;
    copyMessage: string;
    sendMessage: string;
    slashCommands: string;
    working: string;
    progress: (percent: number) => string;
  };
  suggestion: {
    documentMode: string;
    selectionMode: string;
    shortcutHint: string;
    reject: string;
    accept: string;
  };
  pendingEdits: {
    title: (count: number) => string;
    hint: string;
    rejectAll: string;
    acceptAll: string;
    reject: string;
    accept: string;
    proposedChange: string;
    integrityBlocked: string;
    staleWarning: string;
    staleBadge: string;
    staleOnAccept: string;
  };
  welcome: {
    assistantMessage: string;
  };
  chatStream: {
    processing: string;
    stopped: string;
    timeout: string;
    acceptApplied: string;
    acceptAppliedCompile: string;
    compileAfterEditOk: string;
    compileAfterEditFail: string;
    rejectSuggestionHint: string;
    rejectScopeDocument: string;
    rejectScopeStyle: string;
    rejectScopeAllEdits: string;
    resyncFailed: string;
  };
  uploads: {
    uploading: string;
    added: (names: string[]) => string;
    imported: (name: string) => string;
    failed: string;
    zipFailed: string;
  };
  errors: {
    saveFailed: string;
    reload: string;
    revisionFailed: string;
    chatPersistFailed: string;
  };
};

const EN: EditorCopy = {
  masthead: {
    projects: "Projects",
    profile: "Profile",
    integrityGuard: "Integrity Guard",
    integrityOn: "On",
    integrityStrict: "Strict",
    integrityRelaxed: "Relaxed",
  },
  sidebar: {
    files: "Files",
    chats: "Chats",
    fileTree: "File tree",
    outline: "Outline",
    mainBadge: "Main",
    aiDisclaimer: "AI helps with wording. It never invents data or results.",
    label: "Editor sidebar",
    outlineEmpty: "The main file has no sections yet.",
    jumpToLine: (line) => `Go to line ${line}`,
    uploadFiles: "Upload files",
    uploadFolder: "Upload folder",
    importZip: "Import Overleaf ZIP",
    emptyTree: "No files yet. Import a ZIP or upload files.",
    fileActions: "File actions",
    newChat: "New chat",
    noChats: "No chats yet.",
    defaultChatTitle: "New Chat",
    renameChat: "Rename",
    deleteChat: "Delete",
    deleteChatConfirm: "Delete this chat?",
  },
  assetPreview: {
    download: "Download",
    missing: "Could not load this file.",
  },
  toolbar: {
    share: "Share",
    export: "Export",
    score: "Score",
    defense: "Defense",
    tools: "Tools",
    exportPdf: "Export PDF",
    compileBeforeExport: "Compile before exporting",
  },
  typing: {
    field: "LaTeX source",
    leaveField: "Tab indents the line. Press Esc, then Tab, to leave the text.",
    cannotStyle: "Select words inside one paragraph, without cutting a command in half.",
  },
  statusBar: {
    saveState: {
      saved: "Saved",
      saving: "Saving…",
      unsaved: "Unsaved changes",
      retrying: "Not saved yet, trying again…",
      failed: "Not saved",
    },
    saveNow: "Save now",
    words: (n) => `${n.toLocaleString("en")} ${n === 1 ? "word" : "words"}`,
    wordsHelp:
      "Text, headings and captions of the whole paper, included files too. Formulas and references are not counted.",
    lines: (n) => `${n.toLocaleString("en")} ${n === 1 ? "line" : "lines"}`,
    linesHelp: "Lines in the open file",
    lineWrap: (on) => (on ? "Line wrap: on" : "Line wrap: off"),
    lineWrapHelp: (on) =>
      on
        ? "Long lines continue on the next row. Turn this off to keep each line on one row."
        : "Long lines run off the side. Turn this on to continue them on the next row.",
  },
  pdf: {
    compile: "Compile",
    compiling: "Compiling…",
    noPdfYet: "No PDF yet",
    pagesOf: (current, total) => `${current} of ${total} pages`,
    readOnlyEmptyHint: "PDF preview will appear here when the manuscript finishes compiling.",
    fit: "Fit",
    emptyHint: "Press Compile to see your paper as a PDF here.",
    compilerAuto: "Auto",
    log: "Log",
    findInPdf: "Find in PDF…",
    search: "Search",
    searching: "Searching…",
    searchMatchOf: (current, total) => `${current} of ${total}`,
    searchPrev: "Previous match",
    searchNext: "Next match",
    engineUnavailable:
      "The LaTeX compiler is not available on the server right now. Please try again later.",
    engineMissingDev:
      "pdflatex was not found. Install a TeX distribution (TeX Live, MacTeX or MiKTeX), then restart the backend.",
    engineChecking: "Checking the LaTeX compiler…",
    compilerTitle: "LaTeX compiler",
    compileFailed: "Compilation failed.",
    loadFailed: "Could not open the PDF.",
    askDicoFix: "Ask Dico to fix",
    synctexIdle: "Double-click the PDF to jump to its source",
    synctexIdleTouch: "Double-tap the PDF to jump to its source",
    synctexBusy: "Finding the source line…",
    synctexJumped: (place) => `Jumped to ${place}`,
    synctexNoLine: "No source line here. Double-click directly on the text.",
    synctexOutside: (file) => `This part comes from ${file}, which is not a file of this project.`,
    showCaret: "Show the cursor's line in the PDF",
    jumpNoPdf: "Compile the paper first. Then you can look up a line in the PDF.",
    jumpNoCaret: "First put the cursor on the line you want to see in the PDF.",
    jumpNotPrinted: "This line is not in the PDF. If you have just written it, compile again.",
  },
  tools: {
    projectInfo: "Project Info",
    logicAudit: "Logic Audit",
    citations: "Citations",
    versions: "Versions",
    close: "Close",
    settings: "Settings",
    autoCompile: "Auto-compile PDF",
    autoCompileHint: "Compile when you save (Ctrl+S) or accept an agent suggestion",
    researcherProfile: "Researcher profile",
    researcherProfileHint: "AI defaults, citation style, auto-save, and affiliation",
    open: "Open",
    darkMode: "Dark mode",
    darkModeHint: "Use a darker workspace theme across the app",
    summary: "Summary",
    stats: {
      words: "Words",
      wordsInText: "Words in Text",
      wordsInHeaders: "Words in Headers",
      wordsInCaptions: "Words in captions",
      headers: "Number of headers",
      figures: "Number of figures",
      mathInlines: "Number of math inlines",
      mathDisplayed: "Number of math displayed",
    },
    citationVerification: "Citation Verification",
    verifyCitations: "Verify citations",
    verifying: "Verifying…",
    noTitleInBib: "No title in BibTeX",
    aiRevisionHistory: "AI revision history",
    versionsHelp: "Versions help",
    revisionsHint:
      "Accept/Reject actions from Dico suggestions are recorded here (L4 audit trail).",
    noRevisions: "No AI revisions yet. Ask Dico to edit or polish your manuscript.",
    revisionAccepted: "Accepted",
    revisionRejected: "Rejected",
    revisionModified: "Modified",
    revisionPending: "Pending",
    charsVsOriginal: "chars vs original",
    noCitationOnFile: "No citation verification on file.",
    noCitationsInManuscript: "No citations found in manuscript.",
    verifiedCitations: (verified, total) => `Verified ${verified}/${total} citations.`,
    citationVerifyError: "Could not verify citations right now. Please try again later.",
    structure: "Structure",
    structureIntro: "IMRAD outline suggestions from Dico. Jump to a section or ask Dico to fix it.",
    structureEmpty:
      "No structure suggestions yet. Run /structure in chat to analyze the manuscript.",
    structureJump: "Jump in editor",
    structureAskDico: "Ask Dico",
    structureApplyFix: "Apply fix",
    structureInsertSkeleton: "Insert empty section",
    structureSkeletonTodo: (section) => `write the ${section} section.`,
    structureSkeletonDescription: (section) => `Empty ${section} section (skeleton only, no text)`,
    structureSkeletonNoAnchor: "Could not find where to place this section in the main file.",
    structureReorder: "Reorder sections",
    structureReorderDescription: (order) =>
      `Sections in IMRaD order: ${order} (moved, not rewritten)`,
    structureAlreadyOrdered:
      "The sections in the main file are already in IMRaD order (sections in other files are not moved).",
    referencesEditDescription: (style) => `Formatted reference list (${style})`,
    structureUnknownSection: "Manuscript",
    citationAskDico: "Ask Dico",
    citationFixAll: "Fix unverified citations",
  },
  share: {
    title: "Share manuscript",
    description:
      "Invite people to work on this paper, or send a view-only link: readers see the LaTeX and PDF, with no editing and no tools.",
    viewOnlyHint: "Readers cannot edit or run Dico.",
    stableLinkHint: "Same URL after compile and save until you disable sharing.",
    viewOnlyLink: "View-only link",
    copied: "Copied to clipboard",
    copyLink: "Copy link",
    disableHint: "Disable sharing to revoke access immediately.",
    disableSharing: "Disable sharing",
    bulletPermanent: "One permanent link per project while sharing is on.",
    bulletLive: "Live LaTeX and PDF update for viewers automatically.",
    createLink: "Create view-only link",
    loadError: "Could not load share settings.",
    createError: "Could not create share link.",
    disableError: "Could not disable sharing.",
    copyError: "Could not copy link to clipboard.",
  },
  logicAudit: {
    intro:
      "Comments only. Your manuscript is not changed. Audit modes use a dedicated engine, independent of the chat provider.",
    staleReport: "Manuscript changed since this audit. Run again for up-to-date results.",
    partialReport:
      "Partial audit: stopped early (timeout or cancel). Re-run for remaining sections.",
    cancel: "Cancel audit",
    auditingInProgress: "New audit running. Previous results stay visible until sections update.",
    jumpToIssue: "Go to line",
    askDico: "Ask Dico",
    claimLabel: "Claim:",
    partialChatStopped: (count) =>
      `Logic audit stopped: **${count}** section(s) already scanned. See **Logic Audit** tab for details.`,
    partialChatTimeout: (count) =>
      `Logic audit timed out: **${count}** section(s) scanned. See **Logic Audit** tab; try fewer sections or Quick mode.`,
    scanQuick: "Quick scan",
    scanQuickSubtitle: "/logic, 2–3 IMRAD sections, Gemini 2.5 Flash, ~1–2 min",
    scanFull: "Full manuscript",
    scanFullSubtitle: (count) =>
      `/logic full, up to 20 sections, Gemini 3.5 Flash, ${count} parts in file`,
    hintQuickSelected:
      "Quick scan of 2–3 sections via Gemini 2.5 Flash, about 1–2 min. Independent of chat provider.",
    hintQuickFull: "Full-manuscript scan (max 20 sections) via Gemini 3.5 Flash, usually 3–8 min.",
    pickSections: "Pick sections to scan",
    selectAll: "Select all",
    imradDefault: "IMRAD default",
    willScanParts: (count) => `Will scan ${count} parts in the LaTeX file.`,
    running: "Running audit…",
    runQuick: "Run Quick audit",
    runQuickFull: "Run full-manuscript audit",
    panelNote: "Uses a dedicated Gemini engine (GOOGLE_API_KEY), independent of chat provider.",
    sectionsSkipped: (count) =>
      `${count} section(s) could not be scanned (API timeout or empty persona response).`,
    noIssues: "No clear issues found.",
    severityCritical: "CRITICAL",
    severityWarning: "WARNING",
    severityInfo: "SUGGESTION",
    crossSection: "Cross-section:",
    weak: "WEAK",
    engineUnavailable:
      "Logic audit needs Google (Gemini) configured on the server. Add GOOGLE_API_KEY in Settings.",
    sectionProgress: (completed, total) => `Sections scanned: ${completed}/${total}`,
    panelLaunch: {
      displayQuick: "Logic audit, Quick",
      displayQuickFull: "Logic audit, full manuscript",
      messageFull: "Run a logic audit on the full manuscript",
      messageQuickSelected: "Quick logic audit on the manuscript",
    },
  },
  llm: {
    paidBadge: "Paid",
    paidChatPlaceholder: "Select a free model to chat…",
    paidChatHint: "Paid models are not available for chat yet.",
    provider: "Provider",
    model: "Model",
    chooseProvider: "Choose the AI provider",
    chooseModel: "Choose the AI model",
  },
  scoreGate: {
    title: "Score manuscript",
    description:
      "Dico evaluates your manuscript before you export PDF, combining AI peer review and technical checks. Score is indicative; final judgement belongs to the author.",
    totalScore: "Total score",
    withAgent: "Combined AI review, structure and citations.",
    heuristicOnly: "Structure, citations and technical checks.",
    compileErrorBanner: "LaTeX compile error. Fix before publishing to ensure the PDF is accurate.",
    reviewSummary: "Review summary",
    note: "Note",
    staleWarning: "Could not update review:",
    criteria: "Scoring criteria",
    footerLoading:
      "Dico is reading abstract, introduction, methods, results and conclusion. Technical criteria on the right are ready.",
    footerCompileError: "PDF is ready to download, but we recommend fixing compile errors first.",
    footerReady: "Export PDF after reviewing the score. See Logic Audit for details.",
    downloadBtn: "Download PDF",
    evaluating: "Evaluating…",
    errorTitle: "Review error",
    dimStructure: "IMRaD Structure",
    dimCompleteness: "Content Completeness",
    dimCitations: "Citations",
    dimLogic: "Argument & Peer Review",
    gradeExcellent: "Excellent",
    gradeGood: "Good",
    gradeFair: "Fair",
    gradeNeedsWork: "Needs improvement",
    gradeFailing: "Failing",
    gradeEvaluating: "Evaluating…",
    hintLoading: "Dico is reading the full manuscript…",
    gatePeerReviewNote:
      "Quick skim for scoring only. Open the Logic Audit tab for full multi-agent review.",
    retryAudit: "Retry AI review",
    topIssues: "Key issues",
    templateBanner:
      "This looks like a template or placeholder. Replace sample text with real research before relying on the score.",
    jumpToSection: "Go to section",
    openCitations: "Open Citations in Tools",
    auditAnimationLabel: "Dico is reading",
    auditPhrases: [
      "Reading abstract…",
      "Analyzing main arguments…",
      "Checking logical flow…",
      "Cross-checking intro and conclusion…",
      "Finding weak claims…",
      "Verifying consistency…",
      "Assessing academic quality…",
      "Summarizing feedback…",
    ],
  },
  mobile: {
    files: "Files",
    editor: "Editor",
    preview: "Preview",
    tools: "Tools",
    chats: "Chats",
  },
  collab: {
    readOnly: {
      commenter: "Commenter, read-only (you can ask Dico)",
      viewer: "Viewer, read-only",
    },
  },
  selectionToolbar: {
    ariaLabel: "Selection actions",
    line: (line) => `L${line}`,
    lineRange: (start, end) => `L${start}–${end}`,
    bold: "Bold",
    italic: "Italic",
    askSelection: "Ask",
    askSelectionTitle: "Ask about this passage (explain, review, chat)",
    editSelection: "Edit",
    editSelectionTitle: "Edit this passage in the manuscript",
    citeSelection: "Cite",
    citeSelectionTitle: "Find papers that support this sentence",
    dismiss: "Dismiss",
  },
  chatDock: {
    openChat: "Open chat",
    quickEditBanner: "Edit mode: changes apply only to the highlighted passage",
    selectionLine: (line) => `Line ${line}`,
    selectionLineRange: (start, end) => `Lines ${start}–${end}`,
    clearSelection: "Clear selection",
    placeholderNoProvider: "Configure an API key to use chat",
    placeholderQuickEdit: "How should this passage be edited?",
    placeholderSelection: "Ask or explain this passage…",
    placeholderDefault: "Ask about your paper… or type / for commands",
    hintEditScope: "Tip: select text or say e.g. «edit Abstract» for precise edits.",
    hintPendingEdits: "A change is waiting above. Accept or reject it, or ask for something else.",
    llmHint: "No LLM provider. Add OPENROUTER_API_KEY or ZAI_API_KEY to .env",
    closeChat: "Close chat",
    collapseChat: "Collapse chat",
    resizeChat: "Drag to resize chat",
    emptySlashHint: (hints) => `Pick a provider and model below. Quick commands: ${hints}.`,
    reasoningTitle: "Reasoning",
    expandChat: "Expand chat",
    stopProcessing: "Stop processing",
    copyMessage: "Copy message",
    sendMessage: "Send message",
    slashCommands: "Chat commands",
    working: "Checking the paper",
    progress: (percent) => `Progress: ${percent}%`,
  },
  suggestion: {
    documentMode: "Dico suggests a change, inline in the editor (red = remove, green = add)",
    selectionMode: "Dico suggests an edit, inline in the editor (red = remove, green = add)",
    shortcutHint: "Ctrl+Enter accepts, Esc rejects",
    reject: "Reject",
    accept: "Accept",
  },
  pendingEdits: {
    title: (count) => `Changes from Dico (${count})`,
    hint: "Click to see it in the text. Ctrl+Enter accepts, Esc rejects",
    rejectAll: "Reject all",
    acceptAll: "Accept all",
    reject: "Reject",
    accept: "Accept",
    proposedChange: "Proposed change",
    integrityBlocked:
      "This change has serious warnings about its content. Reject it, or ask for a revision before accepting.",
    staleWarning: "The file changed since this suggestion was created.",
    staleBadge: "Out of date",
    staleOnAccept: "This edit is out of date. Reject it and ask Dico again.",
  },
  welcome: {
    assistantMessage:
      "Hi, I'm Dico. Ask me to rewrite the abstract, polish a passage, check the structure, or explain some LaTeX. You see every change before it reaches your paper.",
  },
  chatStream: {
    processing: "Processing",
    stopped: "Stopped.",
    timeout: "AI task timed out. Try a shorter scope or a faster model.",
    acceptApplied: "Applied to the draft. Press Ctrl+S to save.",
    acceptAppliedCompile: "Applied to the draft. Compiling PDF…",
    compileAfterEditOk: "PDF updated. Compile succeeded.",
    compileAfterEditFail: "Edit applied but PDF compile failed. Use «Ask Dico to fix».",
    rejectSuggestionHint:
      "Suggestion rejected. A follow-up prompt is in the chat box. Refine your request and send again.",
    rejectScopeDocument: "entire manuscript",
    rejectScopeStyle: "style edit",
    rejectScopeAllEdits: "pending edits",
    resyncFailed: "Could not sync manuscript with the server. Reload the project and try again.",
  },
  uploads: {
    uploading: "Uploading…",
    added: (names) => (names.length === 1 ? `Added ${names[0]}.` : `Added ${names.length} files.`),
    imported: (name) => `Imported project "${name}".`,
    failed: "Upload failed. Try again.",
    zipFailed: "Could not import the ZIP. Try again.",
  },
  errors: {
    saveFailed: "Could not save your latest changes. Check your connection and keep this tab open.",
    reload: "Reload",
    revisionFailed: "Could not update revision history.",
    chatPersistFailed: "Could not save chat history.",
  },
};

const VI: EditorCopy = {
  masthead: {
    projects: "Dự án",
    profile: "Hồ sơ",
    integrityGuard: "Integrity Guard",
    integrityOn: "Bật",
    integrityStrict: "Chặt",
    integrityRelaxed: "Nhẹ",
  },
  sidebar: {
    files: "Tệp",
    chats: "Chat",
    fileTree: "Cây tệp",
    outline: "Dàn ý",
    mainBadge: "Chính",
    aiDisclaimer: "AI hỗ trợ diễn đạt, không bịa dữ liệu hay kết quả.",
    label: "Thanh bên của trình biên tập",
    outlineEmpty: "Chưa có phần nào trong file chính.",
    jumpToLine: (line) => `Tới dòng ${line}`,
    uploadFiles: "Tải tệp lên",
    uploadFolder: "Tải thư mục lên",
    importZip: "Nhập ZIP Overleaf",
    emptyTree: "Chưa có tệp. Nhập ZIP Overleaf hoặc tải tệp lên.",
    fileActions: "Thao tác tệp",
    newChat: "Chat mới",
    noChats: "Chưa có cuộc trò chuyện.",
    defaultChatTitle: "Chat mới",
    renameChat: "Đổi tên",
    deleteChat: "Xóa",
    deleteChatConfirm: "Xóa cuộc trò chuyện này?",
  },
  assetPreview: {
    download: "Tải xuống",
    missing: "Không tải được tệp này.",
  },
  toolbar: {
    share: "Chia sẻ",
    export: "Xuất",
    score: "Chấm điểm",
    defense: "Phản biện",
    tools: "Công cụ",
    exportPdf: "Xuất PDF",
    compileBeforeExport: "Biên dịch trước khi xuất",
  },
  typing: {
    field: "Mã nguồn LaTeX",
    leaveField: "Tab thụt dòng. Muốn rời ô này, bấm Esc rồi bấm Tab.",
    cannotStyle: "Hãy bôi đen trọn chữ trong đoạn văn, đừng cắt ngang một lệnh LaTeX.",
  },
  statusBar: {
    saveState: {
      saved: "Đã lưu",
      saving: "Đang lưu…",
      unsaved: "Có thay đổi chưa lưu",
      retrying: "Chưa lưu được, đang thử lại…",
      failed: "Chưa lưu được",
    },
    saveNow: "Lưu ngay",
    words: (n) => `${n.toLocaleString("vi")} từ`,
    wordsHelp:
      "Nội dung, tiêu đề và chú thích của cả bài, kể cả các tệp được nạp vào. Không tính công thức và trích dẫn.",
    lines: (n) => `${n.toLocaleString("vi")} dòng`,
    linesHelp: "Số dòng của tệp đang mở",
    lineWrap: (on) => (on ? "Tự xuống dòng: bật" : "Tự xuống dòng: tắt"),
    lineWrapHelp: (on) =>
      on
        ? "Dòng dài nối tiếp ở hàng dưới. Tắt đi nếu muốn mỗi dòng nằm trên đúng một hàng."
        : "Dòng dài chạy ra ngoài khung. Bật lên để dòng nối tiếp ở hàng dưới.",
  },
  pdf: {
    compile: "Biên dịch",
    compiling: "Đang biên dịch…",
    noPdfYet: "Chưa có PDF",
    pagesOf: (current, total) => `Trang ${current}/${total}`,
    readOnlyEmptyHint: "Bản xem PDF sẽ hiện ở đây sau khi biên dịch xong bài nghiên cứu.",
    fit: "Vừa khung",
    emptyHint: "Nhấn Biên dịch để xem bài dưới dạng PDF ở đây.",
    compilerAuto: "Tự động",
    log: "Nhật ký",
    findInPdf: "Tìm trong PDF…",
    search: "Tìm",
    searching: "Đang tìm…",
    searchMatchOf: (current, total) => `${current}/${total}`,
    searchPrev: "Kết quả trước",
    searchNext: "Kết quả sau",
    engineUnavailable:
      "Trình biên dịch LaTeX trên server hiện chưa sẵn sàng. Vui lòng thử lại sau.",
    engineMissingDev:
      "Chưa tìm thấy pdflatex. Cài một bản TeX (TeX Live, MacTeX hoặc MiKTeX) rồi khởi động lại backend.",
    engineChecking: "Đang kiểm tra trình biên dịch LaTeX…",
    compilerTitle: "Trình biên dịch LaTeX",
    compileFailed: "Biên dịch thất bại.",
    loadFailed: "Không mở được PDF.",
    askDicoFix: "Nhờ Dico sửa",
    synctexIdle: "Nhấp đúp vào PDF để tới dòng mã nguồn",
    synctexIdleTouch: "Chạm hai lần vào PDF để tới dòng mã nguồn",
    synctexBusy: "Đang tìm dòng mã nguồn…",
    synctexJumped: (place) => `Đã tới ${place}`,
    synctexNoLine: "Chỗ này không có dòng mã nguồn. Hãy nhấp đúp ngay trên chữ.",
    synctexOutside: (file) => `Phần này lấy từ ${file}, không phải file trong dự án.`,
    showCaret: "Xem dòng con trỏ đang đứng trong PDF",
    jumpNoPdf: "Hãy biên dịch bài trước, rồi mới xem được dòng nằm ở đâu trong PDF.",
    jumpNoCaret: "Trước tiên hãy đặt con trỏ vào dòng muốn xem trong PDF.",
    jumpNotPrinted: "Dòng này không có trong PDF. Nếu bạn vừa viết nó, hãy biên dịch lại.",
  },
  tools: {
    projectInfo: "Thông tin dự án",
    logicAudit: "Kiểm tra logic",
    citations: "Trích dẫn",
    versions: "Phiên bản",
    close: "Đóng",
    settings: "Cài đặt",
    autoCompile: "Tự biên dịch PDF",
    autoCompileHint: "Biên dịch khi bạn lưu (Ctrl+S) hoặc chấp nhận gợi ý của agent",
    researcherProfile: "Hồ sơ nhà nghiên cứu",
    researcherProfileHint: "Mặc định AI, kiểu trích dẫn, tự lưu và đơn vị công tác",
    open: "Mở",
    darkMode: "Giao diện tối",
    darkModeHint: "Dùng chủ đề tối hơn trên toàn ứng dụng",
    summary: "Tóm tắt",
    stats: {
      words: "Số từ",
      wordsInText: "Từ trong nội dung",
      wordsInHeaders: "Từ trong tiêu đề",
      wordsInCaptions: "Từ trong chú thích",
      headers: "Số tiêu đề",
      figures: "Số hình",
      mathInlines: "Công thức nội dòng",
      mathDisplayed: "Công thức hiển thị",
    },
    citationVerification: "Xác minh trích dẫn",
    verifyCitations: "Xác minh trích dẫn",
    verifying: "Đang xác minh…",
    noTitleInBib: "Không có tiêu đề trong BibTeX",
    aiRevisionHistory: "Lịch sử chỉnh sửa AI",
    versionsHelp: "Trợ giúp phiên bản",
    revisionsHint:
      "Các thao tác Chấp nhận/Từ chối từ gợi ý của Dico được ghi tại đây (nhật ký L4).",
    noRevisions: "Chưa có chỉnh sửa AI. Hãy nhờ Dico chỉnh sửa hoặc polish bản thảo.",
    revisionAccepted: "Đã chấp nhận",
    revisionRejected: "Đã từ chối",
    revisionModified: "Đã sửa",
    revisionPending: "Đang chờ",
    charsVsOriginal: "ký tự so với bản gốc",
    noCitationOnFile: "Chưa có xác minh trích dẫn nào được lưu.",
    noCitationsInManuscript: "Không tìm thấy trích dẫn trong bản thảo.",
    verifiedCitations: (verified, total) => `Đã xác minh ${verified}/${total} trích dẫn.`,
    citationVerifyError: "Không thể xác minh trích dẫn lúc này. Vui lòng thử lại sau.",
    structure: "Cấu trúc",
    structureIntro: "Gợi ý cấu trúc IMRAD từ Dico. Nhảy tới section hoặc nhờ Dico chỉnh trực tiếp.",
    structureEmpty: "Chưa có gợi ý cấu trúc. Chạy /structure trong chat để phân tích bản thảo.",
    structureJump: "Xem trong editor",
    structureAskDico: "Nhờ Dico sửa",
    structureApplyFix: "Sửa ngay",
    structureInsertSkeleton: "Chèn section trống",
    structureSkeletonTodo: (section) => `viết phần ${section}.`,
    structureSkeletonDescription: (section) =>
      `Section ${section} trống (chỉ khung, không có nội dung)`,
    structureSkeletonNoAnchor: "Không tìm được vị trí đặt section này trong file chính.",
    structureReorder: "Sắp xếp lại section",
    structureReorderDescription: (order) =>
      `Các section theo thứ tự IMRaD: ${order} (chỉ di chuyển, không viết lại)`,
    structureAlreadyOrdered:
      "Các section trong file chính đã đúng thứ tự IMRaD (section nằm ở file khác không được di chuyển).",
    referencesEditDescription: (style) => `Danh mục tài liệu tham khảo đã định dạng (${style})`,
    structureUnknownSection: "Bản thảo",
    citationAskDico: "Nhờ Dico sửa",
    citationFixAll: "Sửa trích dẫn chưa xác minh",
  },
  share: {
    title: "Chia sẻ bản thảo",
    description:
      "Mời người cùng làm bài này, hoặc gửi liên kết chỉ xem: người đọc thấy LaTeX và PDF, không chỉnh sửa, không dùng công cụ.",
    viewOnlyHint: "Người đọc không thể chỉnh sửa hay chạy Dico.",
    stableLinkHint: "Cùng URL sau khi biên dịch và lưu cho đến khi bạn tắt chia sẻ.",
    viewOnlyLink: "Liên kết chỉ xem",
    copied: "Đã sao chép",
    copyLink: "Sao chép liên kết",
    disableHint: "Tắt chia sẻ để thu hồi quyền truy cập ngay.",
    disableSharing: "Tắt chia sẻ",
    bulletPermanent: "Một liên kết cố định cho mỗi dự án khi bật chia sẻ.",
    bulletLive: "LaTeX và PDF cập nhật trực tiếp cho người xem.",
    createLink: "Tạo liên kết chỉ xem",
    loadError: "Không tải được cài đặt chia sẻ.",
    createError: "Không tạo được liên kết chia sẻ.",
    disableError: "Không tắt được chia sẻ.",
    copyError: "Không sao chép được liên kết.",
  },
  logicAudit: {
    intro:
      "Chỉ nhận xét, không tự sửa bản thảo. Chế độ audit dùng engine riêng, không phụ thuộc provider trong chat.",
    staleReport: "Bản thảo đã thay đổi sau lần audit này. Chạy lại để có kết quả mới nhất.",
    partialReport:
      "Audit chưa hoàn tất: dừng sớm (timeout hoặc hủy). Chạy lại để quét phần còn lại.",
    cancel: "Hủy audit",
    auditingInProgress: "Đang audit mới. Kết quả cũ vẫn hiển thị cho đến khi có section cập nhật.",
    jumpToIssue: "Tới dòng",
    askDico: "Nhờ Dico",
    claimLabel: "Khẳng định:",
    partialChatStopped: (count) =>
      `Logic audit đã dừng: **${count}** phần đã quét. Xem tab **Logic Audit** để biết chi tiết.`,
    partialChatTimeout: (count) =>
      `Logic audit timeout: **${count}** phần đã quét. Xem tab **Logic Audit**; thử ít section hơn hoặc chế độ Nhanh.`,
    scanQuick: "Quét nhanh",
    scanQuickSubtitle: "/logic, 2–3 phần IMRAD, Gemini 2.5 Flash, ~1–2 phút",
    scanFull: "Toàn bộ bài",
    scanFullSubtitle: (count) =>
      `/logic full, tối đa 20 section, Gemini 3.5 Flash, ${count} phần trong file`,
    hintQuickSelected:
      "Quét nhanh 2–3 phần bằng Gemini 2.5 Flash, khoảng 1–2 phút. Không phụ thuộc provider chat.",
    hintQuickFull: "Quét toàn bộ bài (tối đa 20 phần) bằng Gemini 3.5 Flash, thường 3–8 phút.",
    pickSections: "Chọn phần quét",
    selectAll: "Chọn tất cả",
    imradDefault: "IMRAD mặc định",
    willScanParts: (count) => `Sẽ quét ${count} phần trong file LaTeX.`,
    running: "Đang audit…",
    runQuick: "Chạy Quick audit",
    runQuickFull: "Chạy quét toàn bộ bài",
    panelNote: "Dùng engine Gemini riêng (GOOGLE_API_KEY), không phụ thuộc provider chat.",
    sectionsSkipped: (count) =>
      `${count} phần không quét được (timeout API hoặc persona không phản hồi).`,
    noIssues: "Không có vấn đề rõ ràng.",
    severityCritical: "NGHIÊM TRỌNG",
    severityWarning: "CẢNH BÁO",
    severityInfo: "GỢI Ý",
    crossSection: "Liên section:",
    weak: "YẾU",
    engineUnavailable:
      "Logic audit cần Google (Gemini) trên server. Thêm GOOGLE_API_KEY trong Cài đặt.",
    sectionProgress: (completed, total) => `Đã quét: ${completed}/${total} phần`,
    panelLaunch: {
      displayQuick: "Logic audit, Quick",
      displayQuickFull: "Logic audit, toàn bộ bài",
      messageFull: "Kiểm tra logic toàn bộ bài báo",
      messageQuickSelected: "Kiểm tra logic bài báo",
    },
  },
  llm: {
    paidBadge: "Trả phí",
    paidChatPlaceholder: "Chọn model miễn phí để chat…",
    paidChatHint: "Model trả phí chưa hỗ trợ chat.",
    provider: "Nhà cung cấp",
    model: "Model",
    chooseProvider: "Chọn nhà cung cấp AI",
    chooseModel: "Chọn model AI",
  },
  scoreGate: {
    title: "Chấm điểm bài báo",
    description:
      "Dico đánh giá bản thảo trước khi bạn xuất PDF, kết hợp phản biện AI và kiểm tra kỹ thuật. Điểm số mang tính gợi ý, quyết định cuối thuộc về tác giả.",
    totalScore: "Điểm tổng",
    withAgent: "Kết hợp phản biện AI, cấu trúc và trích dẫn.",
    heuristicOnly: "Cấu trúc, trích dẫn và kỹ thuật.",
    compileErrorBanner: "LaTeX compile lỗi. Sửa lỗi trước khi xuất bản để đảm bảo PDF chính xác.",
    reviewSummary: "Tóm tắt phản biện",
    note: "Lưu ý",
    staleWarning: "Không cập nhật phản biện mới:",
    criteria: "Tiêu chí chấm điểm",
    footerLoading:
      "Dico đang đọc abstract, giới thiệu, phương pháp, kết quả và kết luận. Tiêu chí kỹ thuật bên phải sẵn sàng.",
    footerCompileError: "PDF đã sẵn sàng tải, nhưng khuyến nghị sửa lỗi compile trước.",
    footerReady: "Xuất PDF sau khi xem điểm. Chi tiết logic xem trong Logic Audit.",
    downloadBtn: "Tải PDF",
    evaluating: "Đang đánh giá…",
    errorTitle: "Lỗi phản biện",
    dimStructure: "Cấu trúc IMRaD",
    dimCompleteness: "Độ đầy đủ nội dung",
    dimCitations: "Trích dẫn",
    dimLogic: "Mạch lập luận & phản biện",
    gradeExcellent: "Xuất sắc",
    gradeGood: "Tốt",
    gradeFair: "Khá",
    gradeNeedsWork: "Cần cải thiện",
    gradeFailing: "Chưa đạt",
    gradeEvaluating: "Đang đánh giá…",
    hintLoading: "Dico đang đọc lướt toàn bộ bài…",
    gatePeerReviewNote: "Phản biện nhanh cho chấm điểm. Mở tab Logic Audit để soi sâu đa persona.",
    retryAudit: "Chạy lại phản biện AI",
    topIssues: "Vấn đề nổi bật",
    templateBanner:
      "Bản thảo có vẻ là template/mẫu. Thay nội dung mẫu bằng nghiên cứu thật trước khi tin vào điểm số.",
    jumpToSection: "Đi tới section",
    openCitations: "Mở Citations trong Tools",
    auditAnimationLabel: "Dico đang đọc",
    auditPhrases: [
      "Đọc abstract…",
      "Phân tích luận điểm chính…",
      "Kiểm tra mạch lập luận…",
      "Đối chiếu giới thiệu và kết luận…",
      "Tìm điểm yếu trong lập luận…",
      "Xác minh tính nhất quán…",
      "Đánh giá chất lượng học thuật…",
      "Tổng hợp nhận xét…",
    ],
  },
  mobile: {
    files: "Tệp",
    editor: "Soạn thảo",
    preview: "Xem trước",
    tools: "Công cụ",
    chats: "Hội thoại",
  },
  collab: {
    readOnly: {
      commenter: "Người bình luận, chỉ đọc (vẫn hỏi được Dico)",
      viewer: "Người xem, chỉ đọc",
    },
  },
  selectionToolbar: {
    ariaLabel: "Thao tác vùng chọn",
    line: (line) => `D${line}`,
    lineRange: (start, end) => `D${start}–${end}`,
    bold: "In đậm",
    italic: "In nghiêng",
    askSelection: "Hỏi",
    askSelectionTitle: "Hỏi về đoạn này (giải thích, nhận xét, trò chuyện)",
    editSelection: "Sửa",
    editSelectionTitle: "Sửa đoạn này trong bài viết",
    citeSelection: "Trích dẫn",
    citeSelectionTitle: "Tìm bài làm cơ sở cho câu này",
    dismiss: "Đóng",
  },
  chatDock: {
    openChat: "Mở chat",
    quickEditBanner: "Chế độ sửa: chỉ thay đổi vùng đã bôi đen",
    selectionLine: (line) => `Dòng ${line}`,
    selectionLineRange: (start, end) => `Dòng ${start}–${end}`,
    clearSelection: "Bỏ vùng chọn",
    placeholderNoProvider: "Cấu hình API key để dùng chat",
    placeholderQuickEdit: "Bạn muốn sửa đoạn này thế nào?",
    placeholderSelection: "Hỏi hoặc giải thích đoạn này…",
    placeholderDefault: "Hỏi về bài của bạn… hoặc gõ / để chọn lệnh",
    hintEditScope: "Gợi ý: bôi đen đoạn hoặc nói rõ «sửa Abstract» để chỉnh đúng phần.",
    hintPendingEdits: "Có thay đổi đang chờ ở trên. Chấp nhận, từ chối, hoặc nhắn để chỉnh tiếp.",
    llmHint: "Chưa có provider LLM. Thêm OPENROUTER_API_KEY hoặc ZAI_API_KEY vào .env",
    closeChat: "Đóng chat",
    collapseChat: "Thu gọn chat",
    resizeChat: "Kéo để đổi chiều cao chat",
    emptySlashHint: (hints) => `Chọn provider và model phía dưới. Gõ lệnh nhanh: ${hints}.`,
    reasoningTitle: "Suy luận",
    expandChat: "Mở rộng chat",
    stopProcessing: "Dừng xử lý",
    copyMessage: "Sao chép tin nhắn",
    sendMessage: "Gửi tin nhắn",
    slashCommands: "Lệnh chat",
    working: "Đang kiểm tra bài viết",
    progress: (percent) => `Tiến trình: ${percent}%`,
  },
  suggestion: {
    documentMode: "Dico đề xuất thay đổi ngay trong bài (đỏ là xoá, xanh là thêm)",
    selectionMode: "Dico đề xuất chỉnh sửa ngay trong bài (đỏ là xoá, xanh là thêm)",
    shortcutHint: "Ctrl+Enter chấp nhận, Esc từ chối",
    reject: "Từ chối",
    accept: "Chấp nhận",
  },
  pendingEdits: {
    title: (count) => `Các thay đổi từ Dico (${count})`,
    hint: "Bấm để xem trong bài. Ctrl+Enter chấp nhận, Esc từ chối",
    rejectAll: "Từ chối tất cả",
    acceptAll: "Chấp nhận tất cả",
    reject: "Từ chối",
    accept: "Chấp nhận",
    proposedChange: "Đề xuất thay đổi",
    integrityBlocked:
      "Thay đổi này có cảnh báo nghiêm trọng về nội dung. Hãy từ chối, hoặc nhờ sửa lại trước khi chấp nhận.",
    staleWarning: "File đã thay đổi kể từ khi tạo đề xuất này.",
    staleBadge: "Đã lỗi thời",
    staleOnAccept: "Đề xuất đã lỗi thời. Hãy từ chối và nhờ Dico làm lại.",
  },
  welcome: {
    assistantMessage:
      "Xin chào, tôi là Dico. Bạn có thể nhờ tôi viết lại phần tóm tắt, chỉnh câu chữ, kiểm tra cấu trúc bài hoặc hỏi về LaTeX. Mọi thay đổi đều hiện ra để bạn xem trước khi vào bài.",
  },
  chatStream: {
    processing: "Đang xử lý",
    stopped: "Đã dừng xử lý.",
    timeout: "Tác vụ AI quá thời gian. Thử lại với đoạn ngắn hơn hoặc đổi model.",
    acceptApplied: "Đã áp dụng thay đổi vào bản thảo. Nhấn Ctrl+S để lưu file.",
    acceptAppliedCompile: "Đã áp dụng thay đổi vào bản thảo. Đang compile PDF…",
    compileAfterEditOk: "PDF đã cập nhật. Compile thành công.",
    compileAfterEditFail: "Đã áp dụng sửa nhưng compile lỗi. Dùng «Nhờ Dico sửa».",
    rejectSuggestionHint:
      "Đã từ chối gợi ý. Mình đã gợi ý câu lệnh trong ô chat. Bổ sung yêu cầu rồi gửi lại nhé.",
    rejectScopeDocument: "toàn bộ bản thảo",
    rejectScopeStyle: "biên tập văn phong",
    rejectScopeAllEdits: "các gợi ý chỉnh sửa",
    resyncFailed: "Không đồng bộ được bản thảo với server. Tải lại dự án và thử lại.",
  },
  uploads: {
    uploading: "Đang tải lên…",
    added: (names) =>
      names.length === 1 ? `Đã thêm ${names[0]}.` : `Đã thêm ${names.length} tệp.`,
    imported: (name) => `Đã nhập dự án "${name}".`,
    failed: "Tải lên không thành công. Hãy thử lại.",
    zipFailed: "Chưa nhập được tệp ZIP. Hãy thử lại.",
  },
  errors: {
    saveFailed: "Chưa lưu được thay đổi mới nhất. Hãy kiểm tra kết nối và giữ nguyên thẻ này.",
    reload: "Tải lại",
    revisionFailed: "Không cập nhật được lịch sử phiên bản.",
    chatPersistFailed: "Không lưu được lịch sử chat.",
  },
};

export function editorCopy(lang: UiLanguage): EditorCopy {
  return lang === "vi" ? VI : EN;
}

export function logicAuditModeHint(
  locale: UiLanguage,
  scope: LogicAuditScope = "selected",
): string {
  const t = editorCopy(locale).logicAudit;
  return scope === "full" ? t.hintQuickFull : t.hintQuickSelected;
}

export function revisionActionLabel(locale: UiLanguage, action: string): string {
  const t = editorCopy(locale).tools;
  switch (action.toLowerCase()) {
    case "accepted":
      return t.revisionAccepted;
    case "rejected":
      return t.revisionRejected;
    case "modified":
      return t.revisionModified;
    default:
      return t.revisionPending;
  }
}

/** Map known English citation summaries from the API to the active locale. */
export function translateCitationSummary(locale: UiLanguage, summary: string): string {
  if (!summary) return "";
  const t = editorCopy(locale).tools;
  if (summary === "No citation verification on file.") return t.noCitationOnFile;
  if (summary === "No citations found in manuscript.") return t.noCitationsInManuscript;
  const verifiedMatch = summary.match(/^Verified (\d+)\/(\d+) citations\.$/);
  if (verifiedMatch) {
    return t.verifiedCitations(Number(verifiedMatch[1]), Number(verifiedMatch[2]));
  }
  return summary;
}
