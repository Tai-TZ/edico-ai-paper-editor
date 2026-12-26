/**
 * Runs one compile at a time. What is asked for meanwhile becomes a single compile right after it.
 * `compile` reads the project when it starts, so that one gets the text as it is by then.
 */
export function createCompileQueue(compile: (force: boolean) => Promise<void>) {
  let running = false;
  let waiting: { force: boolean } | null = null;

  return {
    async ask(force: boolean) {
      if (running) {
        waiting = { force: force || Boolean(waiting?.force) };
        return;
      }
      running = true;
      try {
        for (let next: typeof waiting = { force }; next; next = waiting) {
          waiting = null;
          await compile(next.force);
        }
      } finally {
        running = false;
      }
    },
    /** Drop what is waiting; the compile that runs is left to end. */
    forget() {
      waiting = null;
    },
  };
}
