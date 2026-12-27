import { ChevronsRight, SpellCheck, X } from "lucide-react";
import { useRef } from "react";

import { useLocale } from "@/components/locale-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NEXT_MISSPELLING_KEYS, formatKeys, isMac } from "@/lib/shortcut-keys";
import { spellingCopy } from "@/lib/spelling-i18n";
import type { SpellingStatus } from "@/lib/spelling/messages";
import { removeSpellingWord, toggleSpelling, useSpellingWords } from "@/lib/spelling/preferences";

/** The spelling check in the status bar: how many mistakes, and what can be done about them. */
export function SpellingMenu({
  status,
  onNext,
}: {
  status: SpellingStatus;
  /** Go to the next misspelled word. */
  onNext: () => void;
}) {
  const { locale } = useLocale();
  const t = spellingCopy(locale);
  const words = useSpellingWords();
  const goesOnRef = useRef(false);
  const off = status === "off";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        title={t.about}
        className="rounded-sm px-1 hover:text-foreground data-[state=open]:text-foreground"
      >
        {t.status(status)}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="end"
        className="w-72"
        onCloseAutoFocus={(event) => {
          if (!goesOnRef.current) return;
          goesOnRef.current = false;
          // To the text, not back to the button.
          event.preventDefault();
          onNext();
        }}
      >
        <p className="px-2.5 pb-2 pt-1.5 text-xs text-muted-foreground">{t.about}</p>
        {status ? (
          <DropdownMenuItem
            disabled={typeof status !== "number"}
            onSelect={() => {
              goesOnRef.current = true;
            }}
          >
            <ChevronsRight aria-hidden />
            {t.next}
            <kbd className="ml-auto text-xs text-muted-foreground">
              {formatKeys(NEXT_MISSPELLING_KEYS, isMac())}
            </kbd>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={toggleSpelling}>
          <SpellCheck aria-hidden />
          {off ? t.turnOn : t.turnOff}
        </DropdownMenuItem>
        {words.length ? (
          <>
            <DropdownMenuLabel className="mt-1 border-t border-border/60 px-2.5 pb-1 pt-2 text-xs font-medium text-muted-foreground">
              {t.accepted(words.length)}
            </DropdownMenuLabel>
            <div className="soft-scrollbar max-h-40 overflow-y-auto">
              {words.toReversed().map((word) => (
                <DropdownMenuItem
                  key={word}
                  aria-label={t.forget(word)}
                  title={t.forget(word)}
                  className="py-1.5"
                  onSelect={(event) => {
                    event.preventDefault();
                    removeSpellingWord(word);
                  }}
                >
                  <span className="min-w-0 flex-1 truncate">{word}</span>
                  <X aria-hidden className="opacity-60" />
                </DropdownMenuItem>
              ))}
            </div>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
