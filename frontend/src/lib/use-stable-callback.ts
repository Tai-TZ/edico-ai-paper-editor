import { useCallback } from "react";

import { useLatestRef } from "@/lib/use-latest-ref";

/**
 * A function that never changes and always runs the latest `callback`, so that a handler which
 * needs the text does not re-render every panel it is given to with each key. For handlers only:
 * a component that calls it while rendering would not hear that its answer changed.
 */
export function useStableCallback<Args extends unknown[], Result>(
  callback: (...args: Args) => Result,
): (...args: Args) => Result {
  const latest = useLatestRef(callback);
  return useCallback((...args: Args) => latest.current(...args), [latest]);
}
