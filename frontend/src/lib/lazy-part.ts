import { createElement, useEffect, useReducer, type ComponentType } from "react";

/**
 * A part of a page whose code is a separate download. It shows nothing until the code is there, and
 * appears at once when `preload` has already fetched it; `React.lazy` would still show its fallback
 * the first time. When the download fails, only this part is missing and `onFailure` can retry.
 */
export function lazyPart<P extends object>(
  load: () => Promise<ComponentType<P>>,
  onFailure: (retry: () => void) => void,
) {
  let component: ComponentType<P> | undefined;
  let download: Promise<void> | undefined;

  const preload = () => {
    download ??= load().then(
      (loaded) => {
        component = loaded;
      },
      (error: unknown) => {
        download = undefined;
        throw error;
      },
    );
    return download;
  };

  function LazyPart(props: P) {
    const [, showAgain] = useReducer((count: number) => count + 1, 0);
    // A closed dialog does not need its code yet.
    const needed = (props as { open?: boolean }).open !== false;

    useEffect(() => {
      if (!needed || component) return;
      const fetchCode = () => {
        preload().then(showAgain, () => onFailure(fetchCode));
      };
      fetchCode();
    }, [needed]);

    return component ? createElement(component, props) : null;
  }

  return Object.assign(LazyPart, { preload });
}

/** Resolves when the browser has nothing urgent to do (Safari has no `requestIdleCallback`). */
function idle(): Promise<void> {
  return new Promise((resolve) => {
    if ("requestIdleCallback" in globalThis) requestIdleCallback(() => resolve());
    else setTimeout(resolve, 200);
  });
}

/** Fetches parts one by one, each when the browser is idle, so that opening them later is instant. */
export async function preloadWhenIdle(
  parts: { preload: () => Promise<void> }[],
  signal: AbortSignal,
): Promise<void> {
  for (const part of parts) {
    await idle();
    if (signal.aborted) return;
    // A part that could not be fetched now is fetched again when it is opened.
    await part.preload().catch(() => {});
  }
}
