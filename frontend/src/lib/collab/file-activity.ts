/**
 * What is going on in each file of a shared paper, for the file tree (collaboration design §8):
 * who else has it open and how many comment threads on it are still open.
 */

export type FilePeer = { userId: string; name: string; color: string };

export type FileActivity = { peers: FilePeer[]; openComments: number };

export type FileActivityMap = ReadonlyMap<string, FileActivity>;

const EMPTY: FileActivity = { peers: [], openComments: 0 };

function entry(map: Map<string, FileActivity>, path: string): FileActivity {
  let found = map.get(path);
  if (!found) {
    found = { peers: [], openComments: 0 };
    map.set(path, found);
  }
  return found;
}

/** Per file: the people who have it open (in the order given) and its open threads. */
export function buildFileActivity(
  peers: readonly (FilePeer & { file: string })[],
  threads: readonly { file: string; resolved: boolean }[],
): FileActivityMap {
  const map = new Map<string, FileActivity>();
  for (const peer of peers) {
    if (!peer.file) continue;
    const at = entry(map, peer.file);
    if (!at.peers.some((p) => p.userId === peer.userId)) {
      at.peers.push({ userId: peer.userId, name: peer.name, color: peer.color });
    }
  }
  for (const thread of threads) {
    if (!thread.resolved && thread.file) entry(map, thread.file).openComments += 1;
  }
  return map;
}

/** Everything inside `folder` added up, each person once: shown on a collapsed folder. */
export function activityUnder(map: FileActivityMap, folder: string): FileActivity {
  const prefix = `${folder}/`;
  let found: FileActivity | null = null;
  for (const [path, activity] of map) {
    if (!path.startsWith(prefix)) continue;
    found ??= { peers: [], openComments: 0 };
    found.openComments += activity.openComments;
    for (const peer of activity.peers) {
      if (!found.peers.some((p) => p.userId === peer.userId)) found.peers.push(peer);
    }
  }
  return found ?? EMPTY;
}
