import { FileArchive } from "lucide-react";
import { useState } from "react";

import { useLocale } from "@/components/locale-context";
import type { ProjectAsset, ProjectFile } from "@/lib/project-store";
import { bblPathFor, buildSourceZip, sourceZipFilename } from "@/lib/source-export";

const COPY = {
  en: {
    title: "Export source",
    description:
      "All .tex, .bib, style files and figures in one zip, for arXiv or a journal's source upload.",
    strip: "Remove comments (recommended for arXiv)",
    download: "Download source (.zip)",
    includeBbl: (name: string) => `Include ${name} from the last compile (arXiv needs it)`,
    compileForBbl: "Compile once to include the .bbl that arXiv needs (it does not run BibTeX).",
    error: "Could not build the zip.",
  },
  vi: {
    title: "Xuất mã nguồn",
    description:
      "Toàn bộ file .tex, .bib, file định dạng và hình trong một file zip, để nộp lên arXiv hoặc tạp chí.",
    strip: "Xóa comment (nên dùng khi nộp arXiv)",
    download: "Tải mã nguồn (.zip)",
    includeBbl: (name: string) => `Kèm ${name} từ lần biên dịch gần nhất (arXiv cần file này)`,
    compileForBbl: "Hãy biên dịch một lần để kèm file .bbl mà arXiv cần (arXiv không chạy BibTeX).",
    error: "Không tạo được file zip.",
  },
} as const;

type SourceExportSectionProps = {
  projectName: string;
  files: ProjectFile[];
  assets: ProjectAsset[];
  mainFile?: string;
  /** The .bbl BibTeX wrote in the last successful compile, if any. */
  compiledBbl?: string | null;
};

/** Download every project file and asset as a zip, optionally with LaTeX comments removed. */
export function SourceExportSection({
  projectName,
  files,
  assets,
  mainFile = "main.tex",
  compiledBbl = null,
}: SourceExportSectionProps) {
  const { locale } = useLocale();
  const t = COPY[locale];
  const [stripComments, setStripComments] = useState(true);
  const [includeBbl, setIncludeBbl] = useState(true);
  const bblPath = bblPathFor(mainFile);
  const [error, setError] = useState<string | null>(null);

  const download = () => {
    setError(null);
    try {
      const extraFiles = includeBbl && compiledBbl ? [{ path: bblPath, content: compiledBbl }] : [];
      const bytes = buildSourceZip(files, assets, { stripComments, extraFiles });
      const url = URL.createObjectURL(new Blob([bytes.slice()], { type: "application/zip" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = sourceZipFilename(projectName);
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setError(t.error);
    }
  };

  const usesBib = files.some((f) => f.path.toLowerCase().endsWith(".bib"));

  return (
    <section aria-labelledby="source-export-title">
      <h2 id="source-export-title" className="tools-section-title mt-6">
        {t.title}
      </h2>
      <p className="text-[11px] leading-relaxed text-muted-foreground">{t.description}</p>
      <label className="mt-2 flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={stripComments}
          onChange={(e) => setStripComments(e.target.checked)}
          className="h-3.5 w-3.5 accent-[var(--primary)]"
        />
        {t.strip}
      </label>
      <button
        type="button"
        onClick={download}
        disabled={!files.length}
        className="mt-3 inline-flex items-center gap-2 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-secondary disabled:opacity-50"
      >
        <FileArchive className="h-3.5 w-3.5" aria-hidden />
        {t.download}
      </button>
      {usesBib && compiledBbl ? (
        <label className="mt-2 flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={includeBbl}
            onChange={(e) => setIncludeBbl(e.target.checked)}
            className="h-3.5 w-3.5 accent-[var(--primary)]"
          />
          {t.includeBbl(bblPath)}
        </label>
      ) : usesBib ? (
        <p className="mt-2 text-[10px] text-muted-foreground">{t.compileForBbl}</p>
      ) : null}
      {error ? (
        <p className="mt-2 text-[11px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
