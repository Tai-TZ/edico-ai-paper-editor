import type {
  Goal,
  Material,
  PaperPart,
  Role,
  SourceId,
  StepId,
  VenueKind,
} from "@/lib/first-paper";
import type { UiLanguage } from "@/lib/locale-store";
import type { PlanVenue } from "@/lib/submission-plan";

type StepCopy = {
  title: string;
  summary: string;
  todo: string[];
  output: string;
  mistake: string;
  forRole: Record<Role, string>;
  edico: string;
};

type PartCopy = { name: string; answers: string; write: string; mistake: string };

type VenueCopy = {
  name: string;
  what: string;
  reviewed: string;
  length: string;
  goodFor: string;
  why: string;
};

export type FirstPaperCopy = {
  title: string;
  lede: string;
  roleLabel: string;
  roles: Record<Role, string>;
  jump: {
    label: string;
    steps: string;
    plan: string;
    paper: string;
    venues: string;
    review: string;
    trust: string;
    words: string;
  };

  stepsTitle: string;
  stepsLede: string;
  progress: (done: number, total: number) => string;
  todoLabel: string;
  outputLabel: string;
  mistakeLabel: string;
  forYouLabel: (role: string) => string;
  edicoLabel: string;
  markDone: string;
  undoDone: string;
  previous: string;
  next: string;
  stepDone: string;
  steps: Record<StepId, StepCopy>;

  plan: {
    title: string;
    lede: string;
    deadline: string;
    quick: string;
    months: (n: number) => string;
    venue: string;
    venues: Record<PlanVenue, string>;
    example: string;
    summary: (days: number, spare: number) => string;
    tight: (needed: number, days: number) => string;
    passed: string;
    ready: (days: number) => string;
    tick: string;
    done: string;
    until: (days: number, date: string) => string;
    today: string;
    submit: string;
    afterwards: string;
    legend: (daily: boolean, spare: boolean) => string;
    after: Record<
      PlanVenue,
      { review: (date: string) => string; publish: (date: string) => string }
    >;
    aoe: (time: string) => string;
    method: string;
    calendar: string;
    calendarFinish: (step: string) => string;
    calendarDeadline: string;
  };

  reading: {
    title: string;
    lede: string;
    passes: { name: string; time: string; how: string }[];
    note: string;
  };

  paperTitle: string;
  paperLede: string;
  paperShape: string;
  answersLabel: string;
  writeLabel: string;
  parts: Record<PaperPart, PartCopy>;

  venuesTitle: string;
  venuesLede: string;
  venueColumns: { kind: string; path: string; reviewed: string; length: string; goodFor: string };
  venues: Record<VenueKind, VenueCopy>;
  clocks: {
    title: string;
    lede: string;
    neurips: string;
    plos: string;
    submitted: string;
    decision: string;
    firstDecision: string;
    accepted: string;
    published: string;
    days: (n: number) => string;
    note: string;
  };
  pathLegend: string;
  picker: {
    title: string;
    material: string;
    materials: Record<Material, string>;
    goal: string;
    goals: Record<Goal, string>;
    first: string;
    then: string;
    caveat: string;
  };
  ranks: { title: string; lede: string; note: string; share: (n: string) => string };

  reviewTitle: string;
  reviewLede: string;
  reviewFlow: {
    aria: string;
    submit: string;
    editor: string;
    reviewers: string;
    decision: string;
    deskReject: string;
    revise: string;
    outcomes: { name: string; next: string }[];
  };
  accepted: {
    title: string;
    nature: string;
    plos: string;
    of100: (n: number) => string;
    note: string;
  };
  reply: { title: string; tips: string[] };

  trustTitle: string;
  trustLede: string;
  trustYes: string;
  trustNo: string;
  trustQuestions: string[];
  trustResult: {
    start: string;
    warn: (n: number) => string;
    more: (n: number) => string;
    good: string;
  };

  rulesTitle: string;
  rules: { name: string; body: string; source: SourceId }[];

  wordsTitle: string;
  wordsLede: string;
  words: { term: string; meaning: string }[];

  source: string;
  sourcesTitle: string;
  sourcesNote: string;
  sources: Record<SourceId, string>;

  ctaTitle: string;
  ctaBody: string;
  ctaTemplates: string;
  ctaProjects: string;
};

const EN: FirstPaperCopy = {
  title: "Your first paper, one step at a time",
  lede: "Never written one? Start here. This page explains what a paper is, the eight steps from a question to a published page, and how conferences and journals work.",
  roleLabel: "I am a",
  roles: { student: "Student", researcher: "New researcher", developer: "Developer" },
  jump: {
    label: "On this page",
    steps: "The eight steps",
    plan: "Plan from a deadline",
    paper: "Inside a paper",
    venues: "Conference or journal",
    review: "Peer review",
    trust: "Avoid fake venues",
    words: "Words to know",
  },

  stepsTitle: "Eight steps from a question to a published paper",
  stepsLede:
    "One sheet, eight stages. Choose a step to see what to do in it, and mark it when you finish. Your marks are kept in this browser.",
  progress: (done, total) => `${done} of ${total} steps done`,
  todoLabel: "What to do",
  outputLabel: "You finish with",
  mistakeLabel: "Common mistake",
  forYouLabel: (role) => `Tip for a ${role.toLowerCase()}`,
  edicoLabel: "In Edico",
  markDone: "Mark as done",
  undoDone: "Mark as not done",
  previous: "Previous step",
  next: "Next step",
  stepDone: "done",
  steps: {
    question: {
      title: "Find a question",
      summary: "One question nobody has answered yet",
      todo: [
        "Write down a problem you keep running into, in one sentence.",
        "Turn it into a question that data, an experiment or a proof can answer.",
        "Ask who would do something differently once they knew the answer.",
      ],
      output: "One sentence: “We ask whether X does Y in situation Z.”",
      mistake:
        "Picking a topic instead of a question. “AI in education” is a topic; it has no answer.",
      forRole: {
        student:
          "Ask your supervisor which open question in the group is small enough for one term.",
        researcher:
          "Look at the “limitations” and “future work” parts of three recent papers you like.",
        developer:
          "Start from something you had to build because no tool did it. Ask what it does better, and how you would measure that.",
      },
      edico:
        "Type /ask in the chat with your question. It answers from the abstracts of published papers and shows the source of each statement.",
    },
    read: {
      title: "Read what exists",
      summary: "Know what others did, and what is missing",
      todo: [
        "Search with three or four different wordings, then follow the references of the best papers.",
        "Read each paper in passes: decide after the first few minutes if it deserves more.",
        "Keep a table: what they asked, how they did it, what they found, what they left open.",
      ],
      output: "10 to 20 papers in your reference list, and the gap your work fills.",
      mistake: "Reading every paper from the first word to the last. Most deserve one quick pass.",
      forRole: {
        student: "Start with a survey paper: it does the first round of reading for you.",
        researcher: "Note the names that keep coming back. They may be your reviewers.",
        developer:
          "Also read the papers behind the tools you compare with, not only their documentation.",
      },
      edico:
        "Tools → Research finds related work and shows how close each paper is to yours. Add references by DOI in Tools → Citations.",
    },
    work: {
      title: "Do the work",
      summary: "Experiment, study, proof or system",
      todo: [
        "Decide what you will measure, and what you will compare with, before you start.",
        "Write down every setting, version and date as you go.",
        "Keep the results that disagree with you. They belong in the paper too.",
      ],
      output: "Results you can repeat, and one main figure or table that shows them.",
      mistake: "Having nothing to compare with. A number alone does not say if it is good.",
      forRole: {
        student:
          "If people take part in your study, ask your school about ethics approval before you collect anything.",
        researcher:
          "Run a small pilot first. It finds the broken parts while they are cheap to fix.",
        developer: "Benchmark against the tool people use today, on data others can download.",
      },
      edico:
        "This step happens outside Edico. Come back with your figures and tables: you can paste a table straight from a spreadsheet.",
    },
    venue: {
      title: "Choose where to send it",
      summary: "Conference, journal or workshop",
      todo: [
        "See where the papers you cite most were published. That is your short list.",
        "Read the aims and three recent papers of each place: would yours fit among them?",
        "Check the deadline, the page limit, the fees and the anonymity rules.",
      ],
      output: "One first choice, one backup, and the template of the first choice.",
      mistake: "Choosing after writing. Length, style and even the story depend on the venue.",
      forRole: {
        student:
          "A workshop or student track is a friendly first target. Ask who pays the fee before you submit.",
        researcher:
          "Ask your institution which lists or rankings it counts. They differ by country and by field.",
        developer: "Look for demo and tool tracks, or a software journal such as JOSS.",
      },
      edico:
        "Tools → Research → Where to submit lists venues that recently published work like yours. Templates has ready formats.",
    },
    write: {
      title: "Write the draft",
      summary: "Figures first, abstract last",
      todo: [
        "Place your main figures and tables, then write the results around them.",
        "Write the method next, then the introduction and discussion.",
        "Write the title and abstract last, when you know what the paper says.",
      ],
      output: "A complete draft that a colleague can read without asking you anything.",
      mistake:
        "Waiting for a perfect first sentence. A rough full draft beats a polished half page.",
      forRole: {
        student:
          "Agree with your supervisor on the authors and their order now, not on the last day.",
        researcher:
          "Ask someone outside your topic to read only the introduction, and to tell you the question.",
        developer: "Explain the idea before the architecture. Readers need to know why before how.",
      },
      edico:
        "Write in LaTeX with completion and a live PDF. Ask Dico to improve a passage: nothing changes until you accept it.",
    },
    check: {
      title: "Check before you send",
      summary: "Remove the reasons for a quick no",
      todo: [
        "Go through the venue's checklist: length, format, anonymity, required statements.",
        "Open every reference and confirm that it exists and says what you claim.",
        "Say how you used AI tools, if the venue asks for it.",
      ],
      output: "A file that follows every rule of the venue.",
      mistake:
        "Leaving references to an AI tool. Invented references are a reason for rejection without review.",
      forRole: {
        student: "Let one friend and one stranger read it. They find different problems.",
        researcher:
          "Look for your own name in the PDF, the file properties and the links if the review is anonymous.",
        developer: "Try your own installation steps on a clean machine.",
      },
      edico:
        "Tools → Preflight checks the submission rules and prepares the cover letter. The export dialog checks that every reference is real and not retracted.",
    },
    review: {
      title: "Submit and answer reviewers",
      summary: "Two or three experts read it",
      todo: [
        "Submit a day early: upload pages are slow on the last evening.",
        "When the reviews arrive, wait a day before you answer.",
        "Reply to every point: what you changed and where, or why you did not.",
      ],
      output: "A revised paper, and a letter that answers each comment.",
      mistake:
        "Arguing with the reviewer. If they misread a passage, other readers will too: rewrite it.",
      forRole: {
        student:
          "A rejection comes with free advice. Fix what you agree with, then send it to your backup.",
        researcher: "Quote each comment, then your answer below it. It saves the reviewer an hour.",
        developer: "Some venues also review the code. Tag the version you submitted.",
      },
      edico:
        "Paste the reviews into Peer-review response to draft an answer to each point, and export a copy with the changes marked.",
    },
    publish: {
      title: "Publish and share",
      summary: "It gets a permanent address",
      todo: [
        "Check the final proof line by line. Changes are hard after this.",
        "Put the data and code where others can get them, and link them in the paper.",
        "Tell people: a talk, a short post, a message to the authors you built on.",
      ],
      output: "A paper with a DOI: a link that keeps working and that others can cite.",
      mistake: "Stopping here. A paper nobody hears about is not read.",
      forRole: {
        student: "Add it to your CV and keep the slides. You will need both when you apply.",
        researcher: "Create an ORCID iD, so papers under any spelling of your name stay yours.",
        developer: "Add a “How to cite” section to your repository.",
      },
      edico:
        "Export the source as a zip ready for arXiv, or rehearse your talk with Defense Rehearsal.",
    },
  },

  plan: {
    title: "Plan back from the deadline",
    lede: "Pick the date you must submit. The days until then are shared out over the steps you have left, and a few are kept free at the end.",
    deadline: "Submit by",
    quick: "Or try",
    months: (n) => (n === 1 ? "1 month from now" : `${n} months from now`),
    venue: "Submitting to a",
    venues: { conference: "Conference", journal: "Journal" },
    example: "This is an example, three months from today. Set your own date to change it.",
    summary: (days, spare) =>
      `${days} ${days === 1 ? "day" : "days"} to go${spare > 0 ? `, ${spare} of them kept free` : ""}`,
    tight: (needed, days) =>
      `This is tight: Edico plans at least ${needed} days for the steps left, and there are ${days}. Tick what you already have, pick a later date, or send a smaller piece to a workshop first.`,
    passed: "This date has passed. Pick a new one to see a plan.",
    ready: (days) =>
      `Everything before submitting is done${days > 0 ? `, with ${days} ${days === 1 ? "day" : "days"} left` : ""}. You can submit now.`,
    tick: "Tick the steps you have finished. Their days go to the others.",
    done: "Done",
    until: (days, date) =>
      days === 0 ? `by ${date}` : `${days} ${days === 1 ? "day" : "days"}, until ${date}`,
    today: "Today",
    submit: "Submit",
    afterwards: "After",
    legend: (daily, spare) =>
      `Each box is one ${daily ? "day" : "week"}.${spare ? " The striped days are kept free." : ""}`,
    after: {
      conference: {
        review: (date) => `Decision around ${date}, if it takes as long as NeurIPS 2026`,
        publish: () => "At the conference; the date is in the call for papers",
      },
      journal: {
        review: (date) => `First reply around ${date}, at the PLOS ONE median`,
        publish: (date) => `If accepted, around ${date}, at the PLOS ONE median`,
      },
    },
    aoe: (time) =>
      `Many conferences write “AoE”, anywhere on Earth: the date counts until it is over in every time zone. For this deadline that is ${time} where you are. Check the call for the exact time.`,
    method:
      "The split is Edico's own starting point, not a rule: the work gets the most days, then writing. It starts again from today each time you open this page.",
    calendar: "Add to my calendar",
    calendarFinish: (step) => `Paper: finish “${step}”`,
    calendarDeadline: "Paper: submission deadline",
  },

  reading: {
    title: "How long to spend on a paper",
    lede: "S. Keshav's three-pass method, with the times he gives for a beginner.",
    passes: [
      {
        name: "First pass",
        time: "5 to 10 minutes",
        how: "Title, abstract, introduction, headings, conclusion. Then decide if you go on.",
      },
      {
        name: "Second pass",
        time: "up to 1 hour",
        how: "Figures and main arguments. Skip the proofs. Mark references to read.",
      },
      {
        name: "Third pass",
        time: "4 to 5 hours",
        how: "Rebuild the work in your head and question every assumption. Only for papers you build on.",
      },
    ],
    note: "Bars are drawn to scale, using the longer time of each range.",
  },

  paperTitle: "Inside a paper",
  paperLede:
    "Choose a part to see which question it answers. Most papers keep this order, though names change between fields.",
  paperShape: "Read the widths: a paper starts broad, narrows to your work, then opens again.",
  answersLabel: "It answers",
  writeLabel: "Write",
  parts: {
    title: {
      name: "Title and authors",
      answers: "What is this about, and who stands behind it?",
      write: "The finding or the method in about a dozen words, with the words people search for.",
      mistake: "A clever title that hides the topic.",
    },
    abstract: {
      name: "Abstract",
      answers: "Should I read the rest?",
      write: "Problem, what you did, the main result with a number, why it matters.",
      mistake: "Promising results instead of giving them.",
    },
    introduction: {
      name: "Introduction",
      answers: "Why does this matter, and what is missing?",
      write: "The problem, what is known, the gap, then your contribution in a short list.",
      mistake: "Starting with the history of the whole field.",
    },
    related: {
      name: "Related work",
      answers: "What did others do, and how is this different?",
      write: "Group papers by idea. End each group with what it leaves open.",
      mistake: "One sentence per paper, with no comparison.",
    },
    method: {
      name: "Method",
      answers: "What exactly did you do?",
      write: "Enough detail for someone else to repeat it: data, steps, settings, measures.",
      mistake: "Leaving out a choice because it looks obvious to you.",
    },
    results: {
      name: "Results",
      answers: "What did you find?",
      write: "Figures and tables, and what each one shows. Include what did not work.",
      mistake: "Repeating the table in words without saying what it means.",
    },
    discussion: {
      name: "Discussion",
      answers: "What does it mean, and when does it fail?",
      write: "Explain the result, compare it with earlier work, and state the limits yourself.",
      mistake: "Claiming more than the results show.",
    },
    conclusion: {
      name: "Conclusion",
      answers: "What should I remember?",
      write: "The answer to your question in a few sentences, and what comes next.",
      mistake: "Copying the abstract, or adding a new result here.",
    },
    references: {
      name: "References",
      answers: "Where does each claim come from?",
      write: "Only works you opened, in the style of the venue, with a DOI when there is one.",
      mistake: "Citing a paper you only know from another paper.",
    },
  },

  venuesTitle: "Conference, journal, or something else",
  venuesLede:
    "Your field decides most of this. In computer science the main results often appear at conferences; in medicine and many other sciences, in journals. Look at where the papers you cite were published.",
  venueColumns: {
    kind: "Place",
    path: "Path to readers",
    reviewed: "Who checks it",
    length: "Size",
    goodFor: "Good for",
  },
  venues: {
    workshop: {
      name: "Workshop",
      what: "A small meeting on one topic, often attached to a conference",
      reviewed: "Reviewers, usually lighter",
      length: "Short",
      goodFor: "Early work and a first talk",
      why: "People there discuss unfinished work, so you get comments before you invest more.",
    },
    conference: {
      name: "Conference",
      what: "A yearly meeting with a fixed deadline; you present in person",
      reviewed: "Reviewers, one main round",
      length: "Page limit",
      goodFor: "Complete results, and meeting people",
      why: "You get a decision on a known date, and you present to the people who work on the same thing.",
    },
    journal: {
      name: "Journal",
      what: "Published all year; send it when it is ready",
      reviewed: "Reviewers, often several rounds",
      length: "Long",
      goodFor: "The full story, with every detail",
      why: "There is room for everything, and revision rounds let you repair what reviewers find.",
    },
    software: {
      name: "Software journal",
      what: "The paper is short; the software itself is reviewed",
      reviewed: "Reviewers read the code too",
      length: "Very short",
      goodFor: "Open source tools for research",
      why: "JOSS, for example, reviews research software. It asks for an open source license and more than six months of public development.",
    },
    preprint: {
      name: "Preprint",
      what: "You post the PDF yourself, on a server such as arXiv",
      reviewed: "No peer review",
      length: "Any",
      goodFor: "A public date, and early readers",
      why: "It is usually public within days. It is not peer reviewed, so also send it somewhere that is. arXiv asks new authors for an endorsement.",
    },
  },
  clocks: {
    title: "How long until you know",
    lede: "Two real examples, on the same scale.",
    neurips: "Conference: NeurIPS 2026",
    plos: "Journal: PLOS ONE, medians",
    submitted: "Submitted",
    decision: "Decision",
    firstDecision: "First decision",
    accepted: "Accepted",
    published: "Published",
    days: (n) => `day ${n}`,
    note: "NeurIPS: full papers due 6 May, authors told on 24 September 2026. PLOS ONE: papers from January to June 2023, the latest period on its page. Other venues can be much faster or slower.",
  },
  pathLegend: "In the drawings, each ring is a round of review. A dashed ring is a lighter one.",
  picker: {
    title: "Where could yours go first?",
    material: "I have",
    materials: {
      idea: "An idea, few results",
      results: "Complete results",
      thesis: "A finished thesis",
      software: "A working tool",
    },
    goal: "I want most",
    goals: {
      feedback: "Comments on it",
      meet: "To meet people",
      depth: "Room for every detail",
      fast: "To be public soon",
    },
    first: "Try first",
    then: "Then",
    caveat: "A starting point, not a rule. Ask one person who publishes in your field.",
  },
  ranks: {
    title: "What “A*” means",
    lede: "ICORE (formerly CORE) ranks computer science conferences. Few are at the top, so a B or C conference is a normal first target.",
    note: "Share of the 825 ranked conferences, with regional B and C included. For journals, people often quote quartiles: Q1 is the top quarter of its subject list.",
    share: (n) => `${n}% of conferences`,
  },

  reviewTitle: "What happens after you press Submit",
  reviewLede:
    "Peer review means other experts read your paper and advise the editor. In many venues you do not learn their names, and in some they do not learn yours.",
  reviewFlow: {
    aria: "Submitted papers go to an editor, then to reviewers, then to a decision with four outcomes",
    submit: "You submit",
    editor: "Editor reads it",
    reviewers: "2 or 3 reviewers",
    decision: "Decision",
    deskReject: "Rejected without review: wrong topic, or a broken rule",
    revise: "The revised paper goes back",
    outcomes: [
      { name: "Accept", next: "Rare on the first try. Prepare the final version." },
      { name: "Minor changes", next: "Small repairs. Nearly there." },
      { name: "Major changes", next: "Real work, but the door is open. Do it." },
      { name: "Reject", next: "Use the comments, then send it to your backup." },
    ],
  },
  accepted: {
    title: "Rejection is the usual result",
    nature: "Nature",
    plos: "PLOS ONE",
    of100: (n) => `about ${n} of 100 accepted`,
    note: "Nature selects for broad interest. PLOS ONE judges whether the work is sound, not how important it seems (figure for January to June 2023).",
  },
  reply: {
    title: "A reply that works",
    tips: [
      "Copy the comment, then answer below it.",
      "Say what changed and where: “We added the test in Section 4, page 6.”",
      "If you disagree, give the evidence and stay polite.",
    ],
  },

  trustTitle: "Is this journal or conference real?",
  trustLede:
    "Some publishers take the fee and skip the review. Before you send anything, answer these seven questions. They follow the Think. Check. Submit. checklist.",
  trustYes: "Yes",
  trustNo: "No or unsure",
  trustQuestions: [
    "Do you or your colleagues know it, or have you read papers in it?",
    "Is the name its own, and not nearly the same as a better known one?",
    "Can you find who runs it, and a way to contact them?",
    "Does it say how papers are reviewed?",
    "Does it avoid promising acceptance or a very fast review?",
    "Does it state every fee before you submit?",
    "Can you find its papers in a database your field uses?",
  ],
  trustResult: {
    start: "Think of a venue that wrote to you, and answer for it.",
    warn: (n) =>
      n === 1
        ? "1 warning sign. Ask a librarian or a colleague before you send anything."
        : `${n} warning signs. Do not send your paper yet: ask a librarian or a colleague.`,
    more: (n) => (n === 1 ? "Good so far. 1 question left." : `Good so far. ${n} questions left.`),
    good: "No warning sign. Read two of its recent papers, then decide.",
  },

  rulesTitle: "Three rules that protect you",
  rules: [
    {
      name: "Authors did real work, and answer for it",
      body: "The ICMJE asks four things of every author: a substantial contribution, writing or revising the text, approving the final version, and being accountable for it. Paying for the work or leading the group is not enough. A chatbot cannot be an author.",
      source: "icmje",
    },
    {
      name: "One place at a time",
      body: "Do not send the same paper to two journals at once, not even in another language. Wait for the answer, or withdraw it first.",
      source: "overlap",
    },
    {
      name: "Say when AI helped",
      body: "Medical journals that follow the ICMJE ask you to describe how you used AI tools. Other venues have their own rules: read them before you submit.",
      source: "icmje",
    },
  ],

  wordsTitle: "Words to know",
  wordsLede: "You will meet these in the first week.",
  words: [
    {
      term: "Abstract",
      meaning: "The summary at the top of a paper. Often the only part people read.",
    },
    {
      term: "Call for papers (CFP)",
      meaning: "The page where a conference says what it wants, and by when.",
    },
    {
      term: "AoE",
      meaning: "Anywhere on Earth: the deadline passes when the day has ended everywhere (UTC−12).",
    },
    { term: "Camera-ready", meaning: "The final version you send after acceptance." },
    {
      term: "Desk rejection",
      meaning: "The editor says no without sending the paper to reviewers.",
    },
    { term: "Double-blind", meaning: "Authors and reviewers do not see each other's names." },
    { term: "Proceedings", meaning: "The collection of papers of one conference." },
    { term: "DOI", meaning: "A permanent link to a published work, such as 10.1145/…" },
    {
      term: "APC",
      meaning: "Article processing charge: the fee some open access journals ask from authors.",
    },
    { term: "Open access", meaning: "Anyone can read the paper for free." },
    {
      term: "Impact factor",
      meaning:
        "Average citations to a journal's recent papers. It describes the journal, not your paper.",
    },
    {
      term: "Retraction",
      meaning:
        "A published paper withdrawn because of serious errors or misconduct. Do not build on it.",
    },
    { term: "Baseline", meaning: "The simple or existing method you compare yours with." },
    {
      term: "Corresponding author",
      meaning: "The author who handles the messages with the venue.",
    },
  ],

  source: "Source",
  sourcesTitle: "Where the facts come from",
  sourcesNote: "Read on 23 December 2026. Dates and numbers change: check the venue's own page.",
  sources: {
    keshav: "S. Keshav, How to Read a Paper (2007)",
    neurips: "NeurIPS 2026, Call for Papers",
    plos: "PLOS ONE, Journal Information",
    nature: "Nature, Editorial criteria and processes",
    icore: "ICORE conference rankings",
    tcs: "Think. Check. Submit. (journals)",
    tca: "Think. Check. Attend. (conferences)",
    doaj: "DOAJ, directory of open access journals",
    icmje: "ICMJE, the role of authors and contributors",
    overlap: "ICMJE, overlapping publications",
    arr: "ACL Rolling Review, author guidelines",
    arxiv: "arXiv, endorsement",
    joss: "JOSS, submitting a paper",
  },

  ctaTitle: "Start with a blank page that is not blank",
  ctaBody: "Pick a template: the sections are already there, in the format venues expect.",
  ctaTemplates: "Choose a template",
  ctaProjects: "Open my projects",
};

const VI: FirstPaperCopy = {
  title: "Bài báo đầu tiên của bạn, từng bước một",
  lede: "Chưa viết bao giờ? Bắt đầu từ đây. Trang này giải thích bài báo khoa học là gì, tám bước từ một câu hỏi đến khi được đăng, và cách hội nghị, tạp chí hoạt động.",
  roleLabel: "Tôi là",
  roles: { student: "Sinh viên", researcher: "Người mới nghiên cứu", developer: "Lập trình viên" },
  jump: {
    label: "Trong trang này",
    steps: "Tám bước",
    plan: "Lịch từ hạn nộp",
    paper: "Bên trong một bài báo",
    venues: "Hội nghị hay tạp chí",
    review: "Bình duyệt",
    trust: "Tránh nơi đăng giả",
    words: "Từ cần biết",
  },

  stepsTitle: "Tám bước từ một câu hỏi đến bài báo được đăng",
  stepsLede:
    "Một tờ giấy, tám giai đoạn. Chọn một bước để xem cần làm gì, xong thì đánh dấu. Dấu của bạn được lưu trong trình duyệt này.",
  progress: (done, total) => `Đã xong ${done} trên ${total} bước`,
  todoLabel: "Việc cần làm",
  outputLabel: "Xong bước này bạn có",
  mistakeLabel: "Lỗi hay gặp",
  forYouLabel: (role) => `Mẹo cho ${role.toLowerCase()}`,
  edicoLabel: "Trong Edico",
  markDone: "Đánh dấu đã xong",
  undoDone: "Bỏ dấu đã xong",
  previous: "Bước trước",
  next: "Bước tiếp",
  stepDone: "đã xong",
  steps: {
    question: {
      title: "Tìm câu hỏi",
      summary: "Một câu hỏi chưa ai trả lời",
      todo: [
        "Viết ra một vấn đề bạn gặp đi gặp lại, trong đúng một câu.",
        "Đổi nó thành câu hỏi mà dữ liệu, thí nghiệm hoặc chứng minh trả lời được.",
        "Tự hỏi: biết câu trả lời rồi thì ai sẽ làm khác đi?",
      ],
      output: "Một câu: “Chúng tôi hỏi liệu X có làm được Y trong tình huống Z không.”",
      mistake:
        "Chọn chủ đề thay vì câu hỏi. “AI trong giáo dục” là chủ đề, nó không có câu trả lời.",
      forRole: {
        student:
          "Hỏi giảng viên hướng dẫn: câu hỏi nào của nhóm còn mở và đủ nhỏ để làm trong một học kỳ?",
        researcher: "Đọc phần “hạn chế” và “hướng phát triển” của ba bài gần đây mà bạn thích.",
        developer:
          "Bắt đầu từ thứ bạn phải tự làm vì chưa công cụ nào làm được. Hỏi: nó tốt hơn ở điểm nào, và đo điều đó ra sao?",
      },
      edico:
        "Gõ /ask kèm câu hỏi trong khung chat. Câu trả lời dựa trên tóm tắt của các bài đã công bố và ghi rõ nguồn từng ý.",
    },
    read: {
      title: "Đọc những gì đã có",
      summary: "Biết người khác làm gì, còn thiếu gì",
      todo: [
        "Tìm bằng ba, bốn cách diễn đạt khác nhau, rồi lần theo tài liệu tham khảo của những bài hay nhất.",
        "Đọc mỗi bài theo lượt: sau vài phút đầu, quyết định có đáng đọc tiếp không.",
        "Lập bảng: họ hỏi gì, làm thế nào, tìm ra gì, còn bỏ ngỏ gì.",
      ],
      output: "10 đến 20 bài trong danh sách tham khảo, và khoảng trống mà bạn sẽ lấp.",
      mistake: "Bài nào cũng đọc từ chữ đầu đến chữ cuối. Phần lớn chỉ đáng một lượt nhanh.",
      forRole: {
        student: "Bắt đầu bằng một bài tổng quan (survey): người ta đã đọc vòng đầu giúp bạn.",
        researcher:
          "Để ý những cái tên xuất hiện nhiều lần. Có thể họ sẽ là người phản biện bài của bạn.",
        developer:
          "Đọc cả bài báo đứng sau công cụ bạn định so sánh, đừng chỉ đọc tài liệu hướng dẫn.",
      },
      edico:
        "Công cụ → Nghiên cứu tìm các bài liên quan và cho biết bài nào gần với bài của bạn. Thêm tài liệu bằng DOI ở Công cụ → Trích dẫn.",
    },
    work: {
      title: "Làm nghiên cứu",
      summary: "Thí nghiệm, khảo sát, chứng minh, hệ thống",
      todo: [
        "Trước khi bắt đầu, chốt sẽ đo gì và so sánh với cái gì.",
        "Ghi lại mọi thiết lập, phiên bản và ngày tháng trong lúc làm.",
        "Giữ cả kết quả trái với mong đợi. Chúng cũng thuộc về bài báo.",
      ],
      output: "Kết quả làm lại được, và một hình hoặc bảng chính thể hiện nó.",
      mistake: "Không có gì để so sánh. Một con số đứng một mình không nói được là tốt hay xấu.",
      forRole: {
        student:
          "Nếu nghiên cứu có người tham gia, hỏi trường về thủ tục đạo đức trước khi thu thập dữ liệu.",
        researcher: "Chạy thử quy mô nhỏ trước. Lỗi lộ ra lúc sửa còn rẻ.",
        developer: "So với công cụ mọi người đang dùng, trên dữ liệu mà người khác tải về được.",
      },
      edico:
        "Bước này diễn ra ngoài Edico. Làm xong hãy quay lại với hình và bảng: bạn dán thẳng được bảng từ Excel hay Google Sheets.",
    },
    venue: {
      title: "Chọn nơi gửi bài",
      summary: "Hội nghị, tạp chí hay workshop",
      todo: [
        "Xem những bài bạn trích dẫn nhiều nhất đăng ở đâu. Đó là danh sách ngắn của bạn.",
        "Đọc phần giới thiệu và ba bài gần đây của từng nơi: bài của bạn có hợp không?",
        "Kiểm tra hạn nộp, giới hạn trang, chi phí và quy định ẩn danh.",
      ],
      output: "Một lựa chọn chính, một phương án dự phòng, và mẫu bài của nơi bạn chọn.",
      mistake: "Viết xong mới chọn. Độ dài, văn phong, cả cách kể chuyện đều tùy nơi đăng.",
      forRole: {
        student:
          "Workshop hoặc track cho sinh viên là đích đầu tiên dễ thở. Hỏi trước ai sẽ trả lệ phí.",
        researcher:
          "Hỏi cơ quan bạn công nhận danh mục hay bảng xếp hạng nào. Mỗi nước, mỗi ngành một khác.",
        developer: "Tìm track demo hoặc công cụ, hoặc tạp chí phần mềm như JOSS.",
      },
      edico:
        "Công cụ → Nghiên cứu → Nơi nộp bài liệt kê những nơi gần đây đăng bài giống bài của bạn. Mục Mẫu bài có sẵn định dạng.",
    },
    write: {
      title: "Viết bản nháp",
      summary: "Hình trước, tóm tắt sau cùng",
      todo: [
        "Đặt hình và bảng chính vào trước, rồi viết phần kết quả quanh chúng.",
        "Viết tiếp phương pháp, sau đó đến giới thiệu và thảo luận.",
        "Tiêu đề và tóm tắt viết sau cùng, khi bạn đã biết bài nói gì.",
      ],
      output: "Một bản nháp đủ các phần, đồng nghiệp đọc hiểu mà không cần hỏi bạn.",
      mistake: "Chờ câu đầu tiên thật hoàn hảo. Bản nháp thô mà đủ vẫn hơn nửa trang trau chuốt.",
      forRole: {
        student:
          "Thống nhất với giảng viên về danh sách và thứ tự tác giả ngay bây giờ, đừng để ngày cuối.",
        researcher:
          "Nhờ một người ngoài chủ đề đọc riêng phần giới thiệu, rồi nói lại câu hỏi của bài.",
        developer:
          "Giải thích ý tưởng trước, kiến trúc sau. Người đọc cần biết vì sao trước khi biết thế nào.",
      },
      edico:
        "Viết LaTeX có gợi ý lệnh và xem PDF ngay bên cạnh. Nhờ Dico sửa một đoạn: chưa có gì thay đổi cho đến khi bạn đồng ý.",
    },
    check: {
      title: "Kiểm tra trước khi gửi",
      summary: "Bỏ hết lý do khiến bài bị loại sớm",
      todo: [
        "Đi hết danh sách yêu cầu của nơi nộp: độ dài, định dạng, ẩn danh, các tuyên bố bắt buộc.",
        "Mở từng tài liệu tham khảo, chắc rằng nó có thật và nói đúng điều bạn viết.",
        "Ghi rõ bạn đã dùng công cụ AI thế nào, nếu nơi nộp yêu cầu.",
      ],
      output: "Một tệp đúng mọi quy định của nơi nộp.",
      mistake:
        "Giao danh sách tài liệu cho công cụ AI. Tài liệu bịa là lý do bị loại mà không được đọc.",
      forRole: {
        student: "Nhờ một người bạn và một người lạ đọc. Họ tìm ra những lỗi khác nhau.",
        researcher:
          "Nếu bình duyệt ẩn danh, tìm tên mình trong PDF, thuộc tính tệp và các đường link.",
        developer: "Tự chạy lại hướng dẫn cài đặt của mình trên một máy sạch.",
      },
      edico:
        "Công cụ → Trước khi nộp kiểm tra các quy định nộp bài và soạn sẵn thư gửi tòa soạn. Hộp thoại xuất bài kiểm tra tài liệu có thật và không bị rút lại.",
    },
    review: {
      title: "Nộp và trả lời phản biện",
      summary: "Hai, ba chuyên gia sẽ đọc bài",
      todo: [
        "Nộp sớm một ngày: tối cuối cùng trang nộp bài thường rất chậm.",
        "Khi nhận phản biện, chờ một ngày rồi hãy trả lời.",
        "Trả lời từng ý: đã sửa gì, ở đâu, hoặc vì sao không sửa.",
      ],
      output: "Bản đã sửa, và một lá thư trả lời từng nhận xét.",
      mistake:
        "Cãi lại người phản biện. Họ hiểu nhầm thì người khác cũng sẽ hiểu nhầm: hãy viết lại đoạn đó.",
      forRole: {
        student:
          "Bị từ chối vẫn được góp ý miễn phí. Sửa những điểm bạn thấy đúng, rồi gửi sang nơi dự phòng.",
        researcher:
          "Chép lại từng nhận xét, viết câu trả lời ngay bên dưới. Người phản biện đỡ mất công dò.",
        developer: "Có nơi bình duyệt cả mã nguồn. Gắn tag cho đúng phiên bản bạn đã nộp.",
      },
      edico:
        "Dán nhận xét vào mục Phản hồi phản biện để soạn câu trả lời cho từng ý, và xuất bản PDF đánh dấu chỗ đã sửa.",
    },
    publish: {
      title: "Đăng và chia sẻ",
      summary: "Bài có địa chỉ vĩnh viễn",
      todo: [
        "Soát bản in cuối từng dòng. Sau bước này rất khó sửa.",
        "Đưa dữ liệu và mã nguồn lên nơi người khác lấy được, rồi dẫn link trong bài.",
        "Kể cho mọi người: một buổi nói, một bài đăng ngắn, một lời nhắn tới tác giả bạn đã dựa vào.",
      ],
      output: "Một bài báo có DOI: đường link bền vững để người khác trích dẫn.",
      mistake: "Dừng ở đây. Bài không ai biết đến thì không ai đọc.",
      forRole: {
        student: "Ghi vào CV và giữ lại slide. Khi nộp hồ sơ bạn sẽ cần cả hai.",
        researcher: "Tạo mã ORCID, để tên viết kiểu nào thì bài vẫn là của bạn.",
        developer: "Thêm mục “Cách trích dẫn” vào kho mã nguồn.",
      },
      edico:
        "Xuất mã nguồn thành tệp zip sẵn sàng cho arXiv, hoặc tập trả lời câu hỏi với chế độ Chuẩn bị bảo vệ.",
    },
  },

  plan: {
    title: "Tính ngược từ hạn nộp",
    lede: "Chọn ngày bạn phải nộp bài. Số ngày từ nay đến đó được chia cho các bước còn lại, và chừa vài ngày trống ở cuối.",
    deadline: "Hạn nộp",
    quick: "Hoặc thử",
    months: (n) => `${n} tháng nữa`,
    venue: "Nơi nộp",
    venues: { conference: "Hội nghị", journal: "Tạp chí" },
    example: "Đây là ví dụ với hạn nộp ba tháng nữa. Chọn ngày của bạn để thay đổi.",
    summary: (days, spare) =>
      `Còn ${days} ngày${spare > 0 ? `, trong đó chừa trống ${spare} ngày` : ""}`,
    tight: (needed, days) =>
      `Lịch này rất gấp: Edico tính ít nhất ${needed} ngày cho các bước còn lại, mà chỉ còn ${days} ngày. Hãy tick những gì bạn đã có, chọn hạn muộn hơn, hoặc gửi trước một phần nhỏ đến workshop.`,
    passed: "Ngày này đã qua. Chọn ngày mới để xem lịch.",
    ready: (days) =>
      `Mọi việc trước khi nộp đã xong${days > 0 ? `, còn dư ${days} ngày` : ""}. Bạn có thể nộp bài ngay.`,
    tick: "Tick những bước bạn đã xong. Số ngày đó sẽ dồn cho các bước còn lại.",
    done: "Đã xong",
    until: (days, date) => (days === 0 ? `trong ngày ${date}` : `${days} ngày, đến ${date}`),
    today: "Hôm nay",
    submit: "Nộp bài",
    afterwards: "Sau đó",
    legend: (daily, spare) =>
      `Mỗi ô là một ${daily ? "ngày" : "tuần"}.${spare ? " Phần gạch chéo là những ngày chừa trống." : ""}`,
    after: {
      conference: {
        review: (date) => `Có kết quả khoảng ${date}, nếu lâu như NeurIPS 2026`,
        publish: () => "Tại hội nghị; ngày cụ thể có trong thư mời nộp bài",
      },
      journal: {
        review: (date) => `Phản hồi đầu tiên khoảng ${date}, theo trung vị của PLOS ONE`,
        publish: (date) => `Nếu được nhận, khoảng ${date}, theo trung vị của PLOS ONE`,
      },
    },
    aoe: (time) =>
      `Nhiều hội nghị ghi “AoE” (anywhere on Earth): hạn chỉ hết khi ngày đó đã qua ở mọi múi giờ. Với hạn này, đó là ${time} ở chỗ bạn. Hãy xem giờ chính xác trong thư mời nộp bài.`,
    method:
      "Cách chia này là gợi ý ban đầu của Edico, không phải quy định: phần nghiên cứu được nhiều ngày nhất, rồi đến phần viết. Lịch được tính lại từ hôm nay mỗi lần bạn mở trang.",
    calendar: "Thêm vào lịch của tôi",
    calendarFinish: (step) => `Bài báo: xong “${step}”`,
    calendarDeadline: "Bài báo: hạn nộp",
  },

  reading: {
    title: "Nên dành bao lâu cho một bài báo",
    lede: "Cách đọc ba lượt của S. Keshav, với thời gian ông nêu cho người mới.",
    passes: [
      {
        name: "Lượt một",
        time: "5 đến 10 phút",
        how: "Tiêu đề, tóm tắt, giới thiệu, các đề mục, kết luận. Rồi quyết định có đọc tiếp không.",
      },
      {
        name: "Lượt hai",
        time: "tối đa 1 giờ",
        how: "Hình và các lập luận chính. Bỏ qua chứng minh. Đánh dấu tài liệu cần đọc thêm.",
      },
      {
        name: "Lượt ba",
        time: "4 đến 5 giờ",
        how: "Dựng lại công trình trong đầu và nghi ngờ từng giả định. Chỉ dành cho bài bạn dựa vào.",
      },
    ],
    note: "Các thanh vẽ đúng tỉ lệ, theo mức thời gian dài nhất của mỗi lượt.",
  },

  paperTitle: "Bên trong một bài báo",
  paperLede:
    "Chọn một phần để xem nó trả lời câu hỏi nào. Đa số bài giữ thứ tự này, tên gọi có thể khác giữa các ngành.",
  paperShape: "Nhìn bề rộng: bài mở đầu rộng, hẹp dần vào việc bạn làm, rồi mở ra trở lại.",
  answersLabel: "Phần này trả lời",
  writeLabel: "Nên viết",
  parts: {
    title: {
      name: "Tiêu đề và tác giả",
      answers: "Bài nói về gì, ai chịu trách nhiệm?",
      write: "Phát hiện hoặc phương pháp, khoảng mười hai từ, có những từ mà người ta hay tìm.",
      mistake: "Tiêu đề chơi chữ, đọc không ra chủ đề.",
    },
    abstract: {
      name: "Tóm tắt",
      answers: "Có nên đọc tiếp không?",
      write: "Vấn đề, bạn đã làm gì, kết quả chính kèm con số, vì sao đáng quan tâm.",
      mistake: "Hứa sẽ có kết quả thay vì nêu kết quả.",
    },
    introduction: {
      name: "Giới thiệu",
      answers: "Vì sao quan trọng, và còn thiếu gì?",
      write: "Vấn đề, điều đã biết, khoảng trống, rồi đóng góp của bạn trong một danh sách ngắn.",
      mistake: "Mở đầu bằng lịch sử của cả ngành.",
    },
    related: {
      name: "Nghiên cứu liên quan",
      answers: "Người khác đã làm gì, bài này khác ở đâu?",
      write: "Gom các bài theo ý tưởng. Cuối mỗi nhóm, nói rõ còn bỏ ngỏ điều gì.",
      mistake: "Mỗi bài một câu, không so sánh gì.",
    },
    method: {
      name: "Phương pháp",
      answers: "Chính xác bạn đã làm gì?",
      write: "Đủ chi tiết để người khác làm lại: dữ liệu, các bước, thiết lập, thước đo.",
      mistake: "Bỏ qua một lựa chọn vì bạn thấy nó hiển nhiên.",
    },
    results: {
      name: "Kết quả",
      answers: "Bạn tìm ra điều gì?",
      write: "Hình và bảng, kèm ý nghĩa của từng cái. Nêu cả những gì không hiệu quả.",
      mistake: "Đọc lại bảng bằng lời mà không nói nó có nghĩa gì.",
    },
    discussion: {
      name: "Thảo luận",
      answers: "Điều đó có nghĩa gì, khi nào thì sai?",
      write: "Giải thích kết quả, so với các công trình trước, và tự nêu hạn chế.",
      mistake: "Khẳng định nhiều hơn những gì kết quả cho thấy.",
    },
    conclusion: {
      name: "Kết luận",
      answers: "Tôi nên nhớ điều gì?",
      write: "Câu trả lời cho câu hỏi của bạn trong vài câu, và việc nên làm tiếp.",
      mistake: "Chép lại tóm tắt, hoặc thêm kết quả mới ở đây.",
    },
    references: {
      name: "Tài liệu tham khảo",
      answers: "Mỗi khẳng định lấy từ đâu?",
      write: "Chỉ những tài liệu bạn đã mở đọc, đúng kiểu trích dẫn của nơi nộp, kèm DOI nếu có.",
      mistake: "Trích một bài mà bạn chỉ biết qua bài khác.",
    },
  },

  venuesTitle: "Hội nghị, tạp chí, hay nơi khác",
  venuesLede:
    "Ngành của bạn quyết định phần lớn. Trong khoa học máy tính, kết quả chính thường ra mắt ở hội nghị; trong y học và nhiều ngành khác thì ở tạp chí. Hãy xem những bài bạn trích dẫn được đăng ở đâu.",
  venueColumns: {
    kind: "Nơi đăng",
    path: "Đường tới người đọc",
    reviewed: "Ai kiểm tra",
    length: "Độ dài",
    goodFor: "Hợp với",
  },
  venues: {
    workshop: {
      name: "Workshop",
      what: "Buổi họp nhỏ về một chủ đề, thường đi kèm một hội nghị",
      reviewed: "Có phản biện, thường nhẹ hơn",
      length: "Ngắn",
      goodFor: "Kết quả ban đầu và lần thuyết trình đầu tiên",
      why: "Ở đó người ta bàn về công trình còn dang dở, nên bạn được góp ý trước khi đầu tư thêm.",
    },
    conference: {
      name: "Hội nghị",
      what: "Thường họp mỗi năm, hạn nộp cố định, bạn đến trình bày",
      reviewed: "Có phản biện, một vòng chính",
      length: "Giới hạn số trang",
      goodFor: "Kết quả đã đầy đủ, và gặp gỡ mọi người",
      why: "Bạn biết trước ngày có kết quả, và được trình bày với những người làm cùng chủ đề.",
    },
    journal: {
      name: "Tạp chí",
      what: "Nhận bài quanh năm, xong lúc nào gửi lúc đó",
      reviewed: "Có phản biện, thường nhiều vòng",
      length: "Dài",
      goodFor: "Toàn bộ câu chuyện, đủ mọi chi tiết",
      why: "Có chỗ cho mọi thứ, và các vòng sửa giúp bạn vá những gì người phản biện tìm ra.",
    },
    software: {
      name: "Tạp chí phần mềm",
      what: "Bài báo ngắn, phần được xét là chính phần mềm",
      reviewed: "Người phản biện đọc cả mã nguồn",
      length: "Rất ngắn",
      goodFor: "Công cụ mã nguồn mở phục vụ nghiên cứu",
      why: "Ví dụ JOSS bình duyệt phần mềm nghiên cứu. Họ yêu cầu giấy phép mã nguồn mở và hơn sáu tháng phát triển công khai.",
    },
    preprint: {
      name: "Bản preprint",
      what: "Bạn tự đăng tệp PDF lên một kho như arXiv",
      reviewed: "Không có bình duyệt",
      length: "Tùy ý",
      goodFor: "Có ngày công bố, có người đọc sớm",
      why: "Bài thường công khai sau vài ngày. Nó chưa được bình duyệt, nên hãy gửi thêm đến nơi có bình duyệt. arXiv yêu cầu tác giả mới phải có người bảo chứng (endorsement).",
    },
  },
  clocks: {
    title: "Bao lâu thì biết kết quả",
    lede: "Hai ví dụ thật, trên cùng một thang thời gian.",
    neurips: "Hội nghị: NeurIPS 2026",
    plos: "Tạp chí: PLOS ONE, số trung vị",
    submitted: "Nộp bài",
    decision: "Kết quả",
    firstDecision: "Phản hồi đầu tiên",
    accepted: "Được nhận",
    published: "Được đăng",
    days: (n) => `ngày ${n}`,
    note: "NeurIPS: hạn nộp bài đầy đủ 6/5, báo kết quả 24/9/2026. PLOS ONE: các bài từ tháng 1 đến tháng 6/2023, kỳ mới nhất trên trang của họ. Nơi khác có thể nhanh hoặc chậm hơn nhiều.",
  },
  pathLegend:
    "Trong hình, mỗi vòng tròn là một vòng bình duyệt. Vòng nét đứt là bình duyệt nhẹ hơn.",
  picker: {
    title: "Bài của bạn nên gửi đâu trước?",
    material: "Tôi đang có",
    materials: {
      idea: "Ý tưởng, ít kết quả",
      results: "Kết quả đầy đủ",
      thesis: "Luận văn đã xong",
      software: "Công cụ chạy được",
    },
    goal: "Tôi cần nhất",
    goals: {
      feedback: "Được góp ý",
      meet: "Gặp gỡ mọi người",
      depth: "Chỗ cho mọi chi tiết",
      fast: "Công khai sớm",
    },
    first: "Thử trước",
    then: "Sau đó",
    caveat:
      "Đây là gợi ý khởi đầu, không phải luật. Hãy hỏi một người đã đăng bài trong ngành của bạn.",
  },
  ranks: {
    title: "“Hạng A*” nghĩa là gì",
    lede: "ICORE (trước đây là CORE) xếp hạng các hội nghị ngành máy tính. Rất ít nơi ở trên cùng, nên hội nghị hạng B hoặc C là đích đầu tiên bình thường.",
    note: "Tỉ lệ trong 825 hội nghị được xếp hạng, gồm cả hạng B và C khu vực. Với tạp chí, người ta hay nói đến nhóm tứ phân vị: Q1 là một phần tư đứng đầu trong danh sách cùng chuyên ngành.",
    share: (n) => `${n.replace(".", ",")}% số hội nghị`,
  },

  reviewTitle: "Chuyện gì xảy ra sau khi bấm Nộp",
  reviewLede:
    "Bình duyệt nghĩa là các chuyên gia khác đọc bài và tư vấn cho biên tập viên. Ở nhiều nơi bạn không biết tên họ, có nơi họ cũng không biết tên bạn.",
  reviewFlow: {
    aria: "Bài nộp đến biên tập viên, sang người phản biện, rồi có quyết định với bốn khả năng",
    submit: "Bạn nộp bài",
    editor: "Biên tập viên đọc",
    reviewers: "2 đến 3 người phản biện",
    decision: "Quyết định",
    deskReject: "Bị loại ngay: sai chủ đề, hoặc phạm quy định",
    revise: "Bản đã sửa quay lại vòng này",
    outcomes: [
      { name: "Nhận", next: "Hiếm khi xảy ra ngay lần đầu. Chuẩn bị bản cuối." },
      { name: "Sửa nhỏ", next: "Vài chỗ cần chỉnh. Gần xong rồi." },
      { name: "Sửa lớn", next: "Nhiều việc, nhưng cửa vẫn mở. Hãy làm." },
      { name: "Từ chối", next: "Dùng các góp ý, rồi gửi sang nơi dự phòng." },
    ],
  },
  accepted: {
    title: "Bị từ chối là chuyện thường",
    nature: "Nature",
    plos: "PLOS ONE",
    of100: (n) => `nhận khoảng ${n} trên 100 bài`,
    note: "Nature chọn bài được nhiều ngành quan tâm. PLOS ONE xét bài làm có đúng không, không xét có vẻ quan trọng hay không (số liệu tháng 1 đến tháng 6/2023).",
  },
  reply: {
    title: "Cách trả lời hiệu quả",
    tips: [
      "Chép lại nhận xét, rồi trả lời ngay bên dưới.",
      "Nói rõ đã sửa gì, ở đâu: “Chúng tôi đã thêm phép thử ở Mục 4, trang 6.”",
      "Nếu không đồng ý, đưa bằng chứng và giữ lịch sự.",
    ],
  },

  trustTitle: "Tạp chí hay hội nghị này có thật không?",
  trustLede:
    "Có nơi thu tiền rồi bỏ qua khâu bình duyệt. Trước khi gửi bất cứ thứ gì, hãy trả lời bảy câu này. Chúng dựa theo danh sách Think. Check. Submit.",
  trustYes: "Có",
  trustNo: "Không, hoặc chưa rõ",
  trustQuestions: [
    "Bạn hoặc đồng nghiệp có biết nơi này, hay đã đọc bài đăng ở đó chưa?",
    "Tên của nó có riêng biệt, không na ná một nơi nổi tiếng hơn?",
    "Bạn có tìm được ai điều hành và cách liên hệ không?",
    "Họ có nói rõ bài được bình duyệt thế nào không?",
    "Họ có tránh hứa chắc sẽ nhận bài, hoặc bình duyệt siêu nhanh không?",
    "Họ có nêu mọi khoản phí trước khi bạn nộp không?",
    "Bạn có tìm thấy bài của họ trong cơ sở dữ liệu mà ngành bạn dùng không?",
  ],
  trustResult: {
    start: "Nghĩ đến một nơi từng gửi thư mời bạn, rồi trả lời cho nơi đó.",
    warn: (n) => `${n} dấu hiệu đáng ngờ. Đừng gửi bài vội: hỏi thủ thư hoặc đồng nghiệp trước.`,
    more: (n) => `Đến giờ vẫn ổn. Còn ${n} câu.`,
    good: "Không có dấu hiệu đáng ngờ. Đọc thử hai bài gần đây của họ rồi quyết định.",
  },

  rulesTitle: "Ba quy tắc bảo vệ bạn",
  rules: [
    {
      name: "Tác giả là người làm thật và chịu trách nhiệm",
      body: "ICMJE yêu cầu mỗi tác giả đủ bốn điều: đóng góp đáng kể, viết hoặc sửa nội dung, duyệt bản cuối, và chịu trách nhiệm về bài. Chỉ cấp kinh phí hay chỉ quản lý nhóm thì chưa đủ. Chatbot không thể là tác giả.",
      source: "icmje",
    },
    {
      name: "Mỗi lần chỉ gửi một nơi",
      body: "Không gửi cùng một bài cho hai tạp chí cùng lúc, kể cả bằng ngôn ngữ khác. Hãy chờ trả lời, hoặc rút bài trước.",
      source: "overlap",
    },
    {
      name: "Nói rõ khi có AI giúp",
      body: "Các tạp chí y khoa theo ICMJE yêu cầu mô tả bạn đã dùng công cụ AI thế nào. Nơi khác có quy định riêng: đọc trước khi nộp.",
      source: "icmje",
    },
  ],

  wordsTitle: "Từ cần biết",
  wordsLede: "Bạn sẽ gặp chúng ngay tuần đầu tiên.",
  words: [
    { term: "Abstract", meaning: "Tóm tắt ở đầu bài. Nhiều khi là phần duy nhất người ta đọc." },
    { term: "Call for papers (CFP)", meaning: "Trang hội nghị nói họ cần bài gì, hạn khi nào." },
    {
      term: "AoE",
      meaning:
        "Anywhere on Earth: hết hạn khi mọi nơi trên Trái Đất đã qua ngày đó (UTC−12). Theo giờ Việt Nam là 19 giờ hôm sau.",
    },
    { term: "Camera-ready", meaning: "Bản cuối bạn gửi sau khi bài được nhận." },
    { term: "Desk rejection", meaning: "Biên tập viên từ chối mà không gửi cho người phản biện." },
    { term: "Double-blind", meaning: "Tác giả và người phản biện không thấy tên nhau." },
    { term: "Proceedings", meaning: "Kỷ yếu: tập hợp các bài của một hội nghị." },
    { term: "DOI", meaning: "Đường link vĩnh viễn tới một công trình đã đăng, ví dụ 10.1145/…" },
    { term: "APC", meaning: "Phí xử lý bài: khoản mà một số tạp chí truy cập mở thu của tác giả." },
    { term: "Open access", meaning: "Truy cập mở: ai cũng đọc được miễn phí." },
    {
      term: "Impact factor",
      meaning:
        "Số trích dẫn trung bình của các bài gần đây trong một tạp chí. Nó nói về tạp chí, không nói về bài của bạn.",
    },
    {
      term: "Retraction",
      meaning: "Bài đã đăng bị rút lại vì sai sót nghiêm trọng hoặc gian lận. Đừng dựa vào nó.",
    },
    { term: "Baseline", meaning: "Phương pháp đơn giản hoặc có sẵn mà bạn đem ra so sánh." },
    {
      term: "Corresponding author",
      meaning: "Tác giả liên hệ: người trao đổi thư từ với nơi đăng.",
    },
  ],

  source: "Nguồn",
  sourcesTitle: "Thông tin lấy từ đâu",
  sourcesNote:
    "Đọc ngày 23/12/2026. Ngày tháng và số liệu có thể đổi: hãy xem trang chính thức của nơi bạn nộp.",
  sources: {
    keshav: "S. Keshav, How to Read a Paper (2007)",
    neurips: "NeurIPS 2026, Call for Papers",
    plos: "PLOS ONE, Journal Information",
    nature: "Nature, Editorial criteria and processes",
    icore: "Bảng xếp hạng hội nghị ICORE",
    tcs: "Think. Check. Submit. (tạp chí)",
    tca: "Think. Check. Attend. (hội nghị)",
    doaj: "DOAJ, danh mục tạp chí truy cập mở",
    icmje: "ICMJE, vai trò của tác giả và người đóng góp",
    overlap: "ICMJE, công bố trùng lặp",
    arr: "ACL Rolling Review, hướng dẫn cho tác giả",
    arxiv: "arXiv, quy định bảo chứng",
    joss: "JOSS, hướng dẫn nộp bài",
  },

  ctaTitle: "Bắt đầu từ trang giấy không trắng",
  ctaBody: "Chọn một mẫu bài: các mục đã có sẵn, đúng định dạng nơi đăng yêu cầu.",
  ctaTemplates: "Chọn mẫu bài",
  ctaProjects: "Mở dự án của tôi",
};

export function firstPaperCopy(locale: UiLanguage): FirstPaperCopy {
  return locale === "vi" ? VI : EN;
}
