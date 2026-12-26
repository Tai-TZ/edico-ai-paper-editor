import { useMemo, useState, type DragEvent } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  File,
  FilePlus,
  FileText,
  Folder,
  Image as ImageIcon,
  ImagePlus,
  MessageSquare,
  Pencil,
  Play,
  Trash2,
  Upload,
} from "lucide-react";
import { carriesFiles } from "@/lib/figure-files";
import type { ProjectAsset, ProjectFile } from "@/lib/project-store";
import {
  buildProjectFileTree,
  countTreeFiles,
  type ProjectTreeNode,
} from "@/lib/project-file-tree";
import { projectPaths } from "@/lib/project-file-changes";
import { SHOW_EDITOR_IMPORT } from "@/components/workspace/workspace-layout";
import { useLocale } from "@/components/locale-context";
import { editorCopy } from "@/lib/editor-i18n";
import { collabCopy, type CollabCopy } from "@/lib/collab-i18n";
import { activityUnder, type FileActivity, type FileActivityMap } from "@/lib/collab/file-activity";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ProjectFileDialogs, type FileRequest } from "@/components/editor/project-file-dialogs";
import type { ProjectFileActions } from "@/features/editor/state/useFileActions";
import { projectFilesCopy, type ProjectFilesCopy } from "@/lib/project-files-i18n";

type ProjectFileTreeProps = {
  files: ProjectFile[];
  assets: ProjectAsset[];
  activeFile: string;
  mainFile: string;
  isDirty?: boolean;
  onSelectFile: (path: string) => void;
  onUpload?: () => void;
  onUploadFolder?: () => void;
  onUploadZip?: () => void;
  compact?: boolean;
  /** Creating, renaming and deleting; left out for people who may not edit the paper. */
  actions?: ProjectFileActions;
  /** Shared paper: who has each file open and its open comment threads. */
  activity?: FileActivityMap;
};

const MAX_DOTS = 3;

/** Coloured dots for the people who have a file open, and its open comment count. */
function ActivityBadge({ activity, copy }: { activity: FileActivity; copy: CollabCopy }) {
  const { peers, openComments } = activity;
  if (!peers.length && !openComments) return null;
  const parts = [
    peers.length ? copy.fileOpenBy(peers.map((p) => p.name).join(", ")) : "",
    openComments ? copy.fileComments(openComments) : "",
  ].filter(Boolean);
  const description = parts.join(" · ");
  return (
    <span className="project-file-tree-activity" title={description}>
      <span className="sr-only">{description}</span>
      {peers.length ? (
        <span className="project-file-tree-peers" aria-hidden>
          {peers.slice(0, MAX_DOTS).map((peer) => (
            <span
              key={peer.userId}
              className="project-file-tree-peer"
              style={{ backgroundColor: peer.color }}
            />
          ))}
          {peers.length > MAX_DOTS ? (
            <span className="project-file-tree-peer-more">+{peers.length - MAX_DOTS}</span>
          ) : null}
        </span>
      ) : null}
      {openComments ? (
        <span className="project-file-tree-comments" aria-hidden>
          <MessageSquare className="h-3 w-3" strokeWidth={1.75} />
          {openComments}
        </span>
      ) : null}
    </span>
  );
}

function TreeIcon({ node }: { node: ProjectTreeNode }) {
  switch (node.kind) {
    case "folder":
      return <Folder className="project-file-tree-icon" strokeWidth={1.5} />;
    case "tex":
      return <FileText className="project-file-tree-icon text-primary" strokeWidth={1.5} />;
    case "bib":
      return <BookOpen className="project-file-tree-icon text-amber-600" strokeWidth={1.5} />;
    case "image":
      return <ImageIcon className="project-file-tree-icon text-sky-600" strokeWidth={1.5} />;
    case "support":
      return <File className="project-file-tree-icon text-muted-foreground" strokeWidth={1.5} />;
    default:
      return <File className="project-file-tree-icon text-muted-foreground" strokeWidth={1.5} />;
  }
}

/** What every row of one tree has in common. */
type TreeProps = Pick<
  ProjectFileTreeProps,
  "activeFile" | "mainFile" | "isDirty" | "onSelectFile" | "activity" | "actions"
> & {
  mainBadge: string;
  collapsed: Set<string>;
  onToggleFolder: (id: string) => void;
  onRequest: (request: FileRequest) => void;
  /** The folder files are being dragged over; "" is the project itself. */
  dropFolder: string | null;
  copy: ProjectFilesCopy;
  collab: CollabCopy;
};

function RowMenu({ node, tree }: { node: ProjectTreeNode; tree: TreeProps }) {
  const { actions, mainFile, onRequest, copy } = tree;
  const isFolder = node.kind === "folder";
  const holdsMain = isFolder ? mainFile.startsWith(`${node.path}/`) : node.path === mainFile;
  const ask = (kind: "rename" | "delete") => onRequest({ kind, path: node.path, isFolder });
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="project-file-tree-menu"
          aria-label={copy.actionsFor(node.name)}
          title={copy.actionsFor(node.name)}
        >
          <Ellipsis className="h-3.5 w-3.5" strokeWidth={2} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="min-w-[12rem]"
        onCloseAutoFocus={(event) => {
          // Not back to the menu's button when the cursor waits in the caption of a new figure.
          if (document.activeElement instanceof HTMLTextAreaElement) event.preventDefault();
        }}
      >
        {isFolder ? (
          <DropdownMenuItem onSelect={() => onRequest({ kind: "create", folder: node.path })}>
            <FilePlus className="h-3.5 w-3.5" />
            {copy.newFileHere}
          </DropdownMenuItem>
        ) : null}
        {node.kind === "image" ? (
          <DropdownMenuItem onSelect={() => actions?.insertImage(node.path)}>
            <ImagePlus className="h-3.5 w-3.5" />
            {copy.insertImage}
          </DropdownMenuItem>
        ) : null}
        {node.kind === "tex" && !holdsMain ? (
          <DropdownMenuItem onSelect={() => actions?.setMain(node.path)}>
            <Play className="h-3.5 w-3.5" />
            {copy.setMain}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={() => ask("rename")}>
          <Pencil className="h-3.5 w-3.5" />
          {copy.rename}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={holdsMain}
          onSelect={() => ask("delete")}
          className="text-destructive focus:text-destructive"
        >
          <Trash2 className="h-3.5 w-3.5" />
          {holdsMain ? copy.mainStays : copy.delete}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function TreeRow({ node, depth, tree }: { node: ProjectTreeNode; depth: number; tree: TreeProps }) {
  const { activity } = tree;
  const isFolder = node.kind === "folder";
  const isOpen = isFolder && !tree.collapsed.has(node.id);
  const isActive = !isFolder && node.path === tree.activeFile;
  // An open folder shows its files' badges; a collapsed one sums them up.
  const rowActivity = !activity
    ? null
    : isFolder
      ? isOpen
        ? null
        : activityUnder(activity, node.path)
      : (activity.get(node.path) ?? null);

  const handleClick = () => {
    if (isFolder) tree.onToggleFolder(node.id);
    else if (node.editable || node.kind === "image") tree.onSelectFile(node.path);
  };

  return (
    <>
      <div
        className={`project-file-tree-row${isActive ? " is-active" : ""}${!node.editable ? " is-asset" : ""}${isFolder && node.path === tree.dropFolder ? " is-drop" : ""}`}
        data-folder={isFolder ? node.path : node.path.slice(0, -node.name.length - 1)}
      >
        <button
          type="button"
          onClick={handleClick}
          className="project-file-tree-open"
          style={{ paddingLeft: 8 + depth * 14 }}
          title={node.path}
          aria-expanded={isFolder ? isOpen : undefined}
          aria-current={isActive ? "true" : undefined}
        >
          <span className="project-file-tree-chevron" aria-hidden>
            {isFolder ? (
              isOpen ? (
                <ChevronDown className="h-3 w-3" strokeWidth={2} />
              ) : (
                <ChevronRight className="h-3 w-3" strokeWidth={2} />
              )
            ) : null}
          </span>
          <TreeIcon node={node} />
          <span className="project-file-tree-label">{node.name}</span>
          {node.path === tree.mainFile && node.kind === "tex" ? (
            <span className="project-file-tree-badge">{tree.mainBadge}</span>
          ) : null}
          {isActive && tree.isDirty && node.editable ? (
            <span className="file-dirty-mark">*</span>
          ) : null}
          {rowActivity ? <ActivityBadge activity={rowActivity} copy={tree.collab} /> : null}
        </button>
        {tree.actions ? <RowMenu node={node} tree={tree} /> : null}
      </div>
      {isOpen
        ? (node.children ?? []).map((child) => (
            <TreeRow key={child.id} node={child} depth={depth + 1} tree={tree} />
          ))
        : null}
    </>
  );
}

export function ProjectFileTree({
  files,
  assets,
  activeFile,
  mainFile,
  isDirty,
  onSelectFile,
  onUpload,
  onUploadFolder,
  onUploadZip,
  compact = false,
  activity,
  actions,
}: ProjectFileTreeProps) {
  const { locale } = useLocale();
  const t = editorCopy(locale);
  const copy = projectFilesCopy(locale);
  const tree = useMemo(() => buildProjectFileTree(files, assets), [files, assets]);
  const fileCount = useMemo(() => countTreeFiles(tree), [tree]);
  // The closed folders, not the open ones: a new folder shows what is in it.
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [treeOpen, setTreeOpen] = useState(true);
  const [request, setRequest] = useState<FileRequest | null>(null);
  const [dropFolder, setDropFolder] = useState<string | null>(null);
  const folderUnder = (event: DragEvent) =>
    (event.target as Element).closest<HTMLElement>("[data-folder]")?.dataset.folder ?? "";
  const dropHandlers = actions && {
    onDragOver(event: DragEvent) {
      if (!carriesFiles(event.dataTransfer)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setDropFolder(folderUnder(event));
    },
    onDragLeave(event: DragEvent) {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropFolder(null);
    },
    onDrop(event: DragEvent) {
      setDropFolder(null);
      if (!carriesFiles(event.dataTransfer)) return;
      event.preventDefault();
      actions.drop(event.dataTransfer, folderUnder(event));
    },
  };

  const toggleFolder = (id: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div
      className={`project-file-tree${compact ? " is-compact" : ""}${dropFolder === "" ? " is-drop" : ""}`}
      {...dropHandlers}
    >
      <div className="project-file-tree-header">
        <button
          type="button"
          className="project-file-tree-title"
          onClick={() => setTreeOpen((value) => !value)}
          aria-expanded={treeOpen}
        >
          {treeOpen ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          )}
          <span>{t.sidebar.fileTree}</span>
          <span className="project-file-tree-count">{fileCount}</span>
        </button>
        {actions ? (
          <div
            className="project-file-tree-toolbar"
            role="toolbar"
            aria-label={t.sidebar.fileActions}
          >
            <button
              type="button"
              className="project-file-tree-tool"
              title={copy.newFile}
              aria-label={copy.newFile}
              onClick={() => setRequest({ kind: "create", folder: "" })}
            >
              <FilePlus className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            {SHOW_EDITOR_IMPORT && onUpload && onUploadFolder ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className="project-file-tree-tool"
                    title={copy.upload}
                    aria-label={copy.upload}
                  >
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[11rem]">
                  <DropdownMenuItem onClick={onUpload}>
                    <FilePlus className="h-3.5 w-3.5" />
                    {t.sidebar.uploadFiles}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={onUploadFolder}>
                    <Folder className="h-3.5 w-3.5" />
                    {t.sidebar.uploadFolder}
                  </DropdownMenuItem>
                  {onUploadZip ? (
                    <DropdownMenuItem onClick={onUploadZip}>
                      <Upload className="h-3.5 w-3.5" />
                      {t.sidebar.importZip}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </div>
        ) : null}
      </div>

      {treeOpen ? (
        <div className="project-file-tree-body soft-scrollbar">
          {tree.length === 0 ? (
            <p className="project-file-tree-empty">{t.sidebar.emptyTree}</p>
          ) : (
            tree.map((node) => (
              <TreeRow
                key={node.id}
                node={node}
                depth={0}
                tree={{
                  activeFile,
                  mainFile,
                  isDirty,
                  onSelectFile,
                  activity,
                  actions,
                  mainBadge: t.sidebar.mainBadge,
                  collapsed,
                  onToggleFolder: toggleFolder,
                  onRequest: setRequest,
                  dropFolder,
                  copy,
                  collab: collabCopy(locale),
                }}
              />
            ))
          )}
        </div>
      ) : null}

      {actions && request ? (
        <ProjectFileDialogs
          request={request}
          onClose={() => setRequest(null)}
          actions={actions}
          mainFile={mainFile}
          paths={projectPaths(files, assets)}
        />
      ) : null}
    </div>
  );
}
