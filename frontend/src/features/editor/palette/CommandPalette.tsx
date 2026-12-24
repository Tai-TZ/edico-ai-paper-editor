import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { lazy, Suspense, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ErrorBoundary } from "react-error-boundary";

import { useLocale } from "@/components/locale-context";
import { controlsCopy } from "@/lib/controls-i18n";
import { isInDialog } from "@/lib/editable-target";
import { paletteCopy } from "@/lib/palette-i18n";
import type { PaletteEditor } from "./editor";
import type { PaletteListHandle } from "./PaletteList";
import { isPaletteShortcut } from "./shortcut";

const PaletteList = lazy(() => import("./PaletteList").then((m) => ({ default: m.PaletteList })));

/**
 * Finds every tool of the editor by name or by plain words. The input is here, not with the list,
 * so that it takes the first letters while the list is still on its way.
 */
export function CommandPalette({
  open,
  onOpenChange,
  editor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editor: PaletteEditor;
}) {
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      // From every text field too, the chat box for one: the keys mean nothing else there.
      if (!isPaletteShortcut(event) || isInDialog(event.target)) return;
      event.preventDefault();
      if (!event.repeat) onOpenChange(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onOpenChange]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {open ? <PaletteDialog editor={editor} onClose={() => onOpenChange(false)} /> : null}
    </Dialog.Root>
  );
}

function PaletteDialog({ editor, onClose }: { editor: PaletteEditor; onClose: () => void }) {
  const { locale } = useLocale();
  const t = paletteCopy(locale);
  const listId = useId();
  const [query, setQuery] = useState("");
  const [activeId, setActiveId] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<PaletteListHandle>(null);
  const returnTo = useRef<Element | null>(null);
  const afterClose = useRef<(() => void) | undefined>(undefined);

  const onKeyDown = (event: KeyboardEvent) => {
    if (isPaletteShortcut(event)) {
      event.preventDefault();
      if (!event.repeat) onClose();
      return;
    }
    // The Enter that ends a composition belongs to the input method (Telex, VNI).
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.target instanceof HTMLButtonElement) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter") {
      event.preventDefault();
      list.current?.press(event.key);
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      input.current?.focus();
    }
  };

  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 max-md:hidden motion-safe:animate-in motion-safe:fade-in-0" />
      <Dialog.Content
        aria-describedby={undefined}
        onKeyDown={onKeyDown}
        onOpenAutoFocus={(event) => {
          returnTo.current = document.activeElement;
          // On a touch screen the keyboard would cover the list before anyone has seen it.
          if (!window.matchMedia("(pointer: coarse)").matches) return;
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (returnTo.current instanceof HTMLElement) {
            returnTo.current.focus({ preventScroll: true });
          }
          afterClose.current?.();
        }}
        className="group/palette fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none motion-safe:animate-in motion-safe:fade-in-0 md:inset-x-0 md:bottom-auto md:top-[8dvh] md:mx-auto md:h-[min(42rem,84dvh)] md:w-[min(50rem,calc(100vw-3rem))] md:border-2 md:border-foreground md:shadow-[6px_6px_0_0_rgba(0,0,0,0.12)]"
      >
        <Dialog.Title className="sr-only">{t.title}</Dialog.Title>
        <div className="flex items-center gap-2 border-b-[3px] border-double border-foreground pl-5 pr-3 md:pl-7">
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-label={t.label}
            aria-expanded={activeId !== undefined}
            aria-controls={activeId === undefined ? undefined : listId}
            aria-activedescendant={activeId}
            aria-autocomplete="list"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder={t.placeholder}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="min-w-0 flex-1 bg-transparent py-4 font-serif-display text-[1.375rem] tracking-tight outline-none placeholder:text-muted-foreground"
          />
          <Dialog.Close
            aria-label={controlsCopy(locale).close}
            className="flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
          >
            <X aria-hidden className="h-5 w-5" strokeWidth={1.5} />
          </Dialog.Close>
        </div>
        <ErrorBoundary
          onError={() => setActiveId(undefined)}
          fallback={<p className="flex-1 px-7 py-5 font-body text-sm">{t.loadError}</p>}
        >
          <Suspense fallback={<div className="flex-1" />}>
            <PaletteList
              ref={list}
              id={listId}
              query={query}
              editor={editor}
              onActive={setActiveId}
              onClose={(then) => {
                afterClose.current = then;
                onClose();
              }}
            />
          </Suspense>
        </ErrorBoundary>
        <p className="border-t border-foreground/20 px-7 py-2.5 font-sans-ui text-xs text-muted-foreground max-md:hidden">
          {t.keys}
        </p>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
