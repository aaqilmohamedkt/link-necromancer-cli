/**
 * Where the CLI keeps its result cache.
 *
 * Cache entries are trusted: a cached "alive" result is reported without a
 * request. So the cache must never come from the scanned repository, where a
 * hostile commit could plant entries. It lives in the user's own cache
 * folder, in a folder named `link-necromancer`:
 *
 *   Windows   %LOCALAPPDATA%\link-necromancer
 *   macOS     ~/Library/Caches/link-necromancer
 *   elsewhere $XDG_CACHE_HOME/link-necromancer, else ~/.cache/link-necromancer
 *
 * Relative locations are ignored, because they would resolve against the
 * working directory, which is the scanned repository. When there is no
 * usable folder, when it would lie inside the scanned repository, or when it
 * cannot be created, the run uses an in-memory cache and says so once.
 *
 * Opening the cache deletes the files of old entries. DiskCache removes an
 * expired entry only when it is asked for the same key again, so without
 * this the folder would keep every page that was ever checked.
 */

import { promises as fsp } from "node:fs";
import path from "node:path";
import { CACHE_TTL_MS, DiskCache, InMemoryCache, type Cache } from "@link-necromancer/core";

export const CACHE_FOLDER_NAME = "link-necromancer";

export interface CacheLocationInput {
  platform: NodeJS.Platform;
  env: Readonly<Record<string, string | undefined>>;
  /** The user's home folder; undefined when it is not known. */
  homedir: string | undefined;
}

function absolute(p: string | undefined): string | undefined {
  return p !== undefined && p !== "" && path.isAbsolute(p) ? p : undefined;
}

/** The user cache folder for this platform, or undefined when there is none. */
export function userCacheDir(input: CacheLocationInput): string | undefined {
  const home = absolute(input.homedir);
  let base: string | undefined;
  if (input.platform === "win32") {
    base = absolute(input.env.LOCALAPPDATA);
  } else if (input.platform === "darwin") {
    base = home === undefined ? undefined : path.join(home, "Library", "Caches");
  } else {
    base = absolute(input.env.XDG_CACHE_HOME) ?? (home === undefined ? undefined : path.join(home, ".cache"));
  }
  return base === undefined ? undefined : path.join(path.resolve(base), CACHE_FOLDER_NAME);
}

/** True when `dir` is `root` or lies under it. Case-insensitive where the file system usually is. */
function isInside(root: string, dir: string, platform: NodeJS.Platform): boolean {
  const fold = (p: string): string => (platform === "win32" || platform === "darwin" ? p.toLowerCase() : p);
  const rel = path.relative(fold(root), fold(dir));
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/**
 * `p` with its symbolic links resolved. The part of `p` that does not exist
 * yet is kept as it is, so a folder can be compared before it is created.
 */
async function resolveLinks(p: string): Promise<string> {
  const abs = path.resolve(p);
  try {
    return await fsp.realpath(abs);
  } catch {
    const parent = path.dirname(abs);
    return parent === abs ? abs : path.join(await resolveLinks(parent), path.basename(abs));
  }
}

const IN_MEMORY = "results are cached in memory for this run only";

function where(platform: NodeJS.Platform): string {
  if (platform === "win32") return "LOCALAPPDATA is not set to an absolute path";
  if (platform === "darwin") return "the home folder is not known";
  return "neither XDG_CACHE_HOME nor the home folder is set to an absolute path";
}

/** The names DiskCache gives to an entry and to an unfinished write. */
const ENTRY_FILE = /^[0-9a-f]{64}\.json(?:\.\d+\.[0-9a-f]+\.tmp)?$/;

/** An entry is written once, so a file older than this has expired, whatever its kind. */
const LONGEST_TTL_MS = Math.max(...Object.values(CACHE_TTL_MS));

const DELETE_BATCH = 64;

/**
 * Deletes the files of expired entries in `dir`. Only regular files that
 * carry a name DiskCache gives are touched. The age comes from the
 * modification time, so no entry has to be read.
 */
async function deleteExpiredEntries(dir: string): Promise<void> {
  const oldest = Date.now() - LONGEST_TTL_MS;
  const files = (await fsp.readdir(dir, { withFileTypes: true })).filter((e) => e.isFile() && ENTRY_FILE.test(e.name));
  for (let i = 0; i < files.length; i += DELETE_BATCH) {
    await Promise.all(
      files.slice(i, i + DELETE_BATCH).map(async ({ name }) => {
        const file = path.join(dir, name);
        try {
          if ((await fsp.lstat(file)).mtimeMs < oldest) await fsp.unlink(file);
        } catch {
          // Another run deleted it first or has it open. The next run tries again.
        }
      }),
    );
  }
}

/**
 * The run's result cache: a DiskCache in the user cache folder, or an
 * InMemoryCache (after one `notice`) when that folder cannot be used.
 * Never a folder inside `root`, the scanned repository.
 */
export async function openResultCache(
  root: string,
  input: CacheLocationInput,
  notice: (msg: string) => void,
): Promise<Cache> {
  const memory = (why: string): Cache => {
    notice(`necro: notice: ${why}; ${IN_MEMORY}.`);
    return new InMemoryCache();
  };
  const dir = userCacheDir(input);
  if (dir === undefined) return memory(`no user cache folder was found (${where(input.platform)})`);

  const realRoot = await resolveLinks(root);
  const inside = `the user cache folder ${dir} is inside the scanned repository`;
  // Checked before creating anything, so no folder is made inside the repository.
  if (isInside(realRoot, await resolveLinks(dir), input.platform)) return memory(inside);
  try {
    await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    return memory(`the user cache folder ${dir} could not be created${code !== undefined ? ` (${code})` : ""}`);
  }
  // Checked again now that the folder exists: it could have been replaced by a link.
  const realDir = await resolveLinks(dir);
  if (isInside(realRoot, realDir, input.platform)) return memory(inside);
  try {
    await deleteExpiredEntries(realDir);
  } catch {
    // The cleanup only saves disk space; a folder that cannot be listed must not stop the run.
  }
  return new DiskCache(realDir);
}
