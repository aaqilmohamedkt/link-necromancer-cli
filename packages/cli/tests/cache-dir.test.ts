import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readdir, symlink, utimes } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CACHE_TTL_MS, DiskCache, InMemoryCache } from "@link-necromancer/core";
import { CACHE_FOLDER_NAME, openResultCache, userCacheDir } from "../src/cache-dir.js";
import { createContext } from "../src/commands/prepare.js";
import { run } from "../src/main.js";
import { fakePorts, harness, removeDir, tempDir, writeFiles } from "./helpers.js";

const DEAD = "https://docs.acme-tools.dev/old";
const ALIVE = "https://docs.acme-tools.dev/guide";

let root: string;
let outside: string;
beforeEach(async () => {
  root = await tempDir("necro-repo-");
  outside = await tempDir("necro-home-");
});
afterEach(async () => {
  await removeDir(root);
  await removeDir(outside);
});

describe("userCacheDir", () => {
  it("uses LOCALAPPDATA on Windows", () => {
    expect(userCacheDir({ platform: "win32", env: { LOCALAPPDATA: outside }, homedir: root })).toBe(
      join(outside, CACHE_FOLDER_NAME),
    );
  });

  it("uses Library/Caches in the home folder on macOS", () => {
    expect(userCacheDir({ platform: "darwin", env: { XDG_CACHE_HOME: root }, homedir: outside })).toBe(
      join(outside, "Library", "Caches", CACHE_FOLDER_NAME),
    );
  });

  it("uses XDG_CACHE_HOME elsewhere, then .cache in the home folder", () => {
    expect(userCacheDir({ platform: "linux", env: { XDG_CACHE_HOME: outside }, homedir: root })).toBe(
      join(outside, CACHE_FOLDER_NAME),
    );
    expect(userCacheDir({ platform: "linux", env: {}, homedir: outside })).toBe(
      join(outside, ".cache", CACHE_FOLDER_NAME),
    );
  });

  it("ignores relative or empty locations, which would resolve inside the working directory", () => {
    expect(userCacheDir({ platform: "win32", env: { LOCALAPPDATA: "cache" }, homedir: outside })).toBeUndefined();
    expect(userCacheDir({ platform: "win32", env: { LOCALAPPDATA: "" }, homedir: outside })).toBeUndefined();
    expect(userCacheDir({ platform: "linux", env: { XDG_CACHE_HOME: "rel" }, homedir: outside })).toBe(
      join(outside, ".cache", CACHE_FOLDER_NAME),
    );
    expect(userCacheDir({ platform: "linux", env: {}, homedir: "rel" })).toBeUndefined();
    expect(userCacheDir({ platform: "darwin", env: {}, homedir: undefined })).toBeUndefined();
  });
});

describe("openResultCache", () => {
  it("returns a DiskCache in the user cache folder and says nothing", async () => {
    const notices: string[] = [];
    const cache = await openResultCache(root, { platform: "linux", env: { XDG_CACHE_HOME: outside }, homedir: root }, (m) =>
      notices.push(m),
    );
    expect(cache).toBeInstanceOf(DiskCache);
    await cache.set("http:https://a.dev/", { status: 200 }, 60_000);
    expect((await readdir(join(outside, CACHE_FOLDER_NAME))).length).toBe(1);
    expect(notices).toEqual([]);
    expect(existsSync(join(root, ".necromancer"))).toBe(false);
  });

  it("uses memory, with one notice, when the folder would lie inside the scanned repository", async () => {
    const notices: string[] = [];
    const cache = await openResultCache(root, { platform: "linux", env: { XDG_CACHE_HOME: join(root, "sub") }, homedir: root }, (m) =>
      notices.push(m),
    );
    expect(cache).toBeInstanceOf(InMemoryCache);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("inside the scanned repository");
    expect(notices[0]).toContain("in memory");
    expect(existsSync(join(root, "sub"))).toBe(false);
  });

  it("creates no folder in the scanned repository when both are reached through a link", async () => {
    // The temporary folder of macOS is such a link.
    await mkdir(join(root, "repo"));
    const link = join(outside, "link");
    await symlink(root, link, "junction");
    const repo = join(link, "repo");
    const cache = await openResultCache(repo, { platform: "linux", env: { XDG_CACHE_HOME: join(repo, "a", "b") }, homedir: repo }, () => undefined);
    expect(cache).toBeInstanceOf(InMemoryCache);
    expect(await readdir(join(root, "repo"))).toEqual([]);
  });

  it("uses memory when the folder is the repository itself", async () => {
    const notices: string[] = [];
    const cache = await openResultCache(join(root, CACHE_FOLDER_NAME), { platform: "linux", env: { XDG_CACHE_HOME: root }, homedir: root }, (m) =>
      notices.push(m),
    );
    expect(cache).toBeInstanceOf(InMemoryCache);
    expect(notices).toHaveLength(1);
  });

  it("uses memory, with one notice, when the folder cannot be created", async () => {
    await writeFiles(outside, { "a-file": "not a directory\n" });
    const notices: string[] = [];
    const cache = await openResultCache(root, { platform: "linux", env: { XDG_CACHE_HOME: join(outside, "a-file") }, homedir: root }, (m) =>
      notices.push(m),
    );
    expect(cache).toBeInstanceOf(InMemoryCache);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("could not be created");
  });

  it("uses memory, with one notice, when there is no user cache folder", async () => {
    const notices: string[] = [];
    const cache = await openResultCache(root, { platform: "win32", env: {}, homedir: outside }, (m) => notices.push(m));
    expect(cache).toBeInstanceOf(InMemoryCache);
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain("LOCALAPPDATA");
  });
});

describe("openResultCache: files of expired entries", () => {
  const HOUR_MS = 3_600_000;
  const LONGEST_TTL_MS = Math.max(...Object.values(CACHE_TTL_MS));
  const hex = (n: number): string => n.toString(16).padStart(64, "0");

  /** Writes `names` into `dir` with a modification time `ageMs` ago. */
  async function writeAged(dir: string, names: readonly string[], ageMs: number): Promise<void> {
    await writeFiles(dir, Object.fromEntries(names.map((name) => [name, "{}"])));
    const time = new Date(Date.now() - ageMs);
    for (const name of names) await utimes(join(dir, name), time, time);
  }

  async function open(notices: string[] = []): Promise<unknown> {
    return openResultCache(root, { platform: "linux", env: { XDG_CACHE_HOME: outside }, homedir: root }, (m) => notices.push(m));
  }

  it("deletes entries and unfinished writes older than the longest lifetime, and keeps newer ones", async () => {
    const dir = join(outside, CACHE_FOLDER_NAME);
    const old = Array.from({ length: 150 }, (_, i) => `${hex(i)}.json`);
    const recent = [`${hex(1000)}.json`, `${hex(1001)}.json.42.0123456789ab.tmp`];
    await writeAged(dir, [...old, `${hex(2000)}.json.42.0123456789ab.tmp`], LONGEST_TTL_MS + HOUR_MS);
    await writeAged(dir, recent, LONGEST_TTL_MS - HOUR_MS);
    const notices: string[] = [];
    expect(await open(notices)).toBeInstanceOf(DiskCache);
    expect((await readdir(dir)).sort()).toEqual(recent);
    expect(notices).toEqual([]);
  });

  it("keeps every file and folder that the cache did not name", async () => {
    const dir = join(outside, CACHE_FOLDER_NAME);
    const others = ["notes.json", `${hex(1)}.json.bak`, `x${hex(2)}.json`, `${hex(3).slice(1)}.json`, `${hex(10).toUpperCase()}.json`];
    await writeAged(dir, others, 2 * LONGEST_TTL_MS);
    const folder = `${hex(4)}.json`;
    await mkdir(join(dir, folder));
    await writeAged(join(dir, folder), [`${hex(5)}.json`], 2 * LONGEST_TTL_MS);
    const time = new Date(Date.now() - 2 * LONGEST_TTL_MS);
    await utimes(join(dir, folder), time, time);
    await open();
    expect((await readdir(dir)).sort()).toEqual([...others, folder].sort());
    expect(await readdir(join(dir, folder))).toEqual([`${hex(5)}.json`]);
  });

  it("deletes nothing when the folder lies inside the scanned repository", async () => {
    const dir = join(root, CACHE_FOLDER_NAME);
    await writeAged(dir, [`${hex(1)}.json`], 2 * LONGEST_TTL_MS);
    await openResultCache(root, { platform: "linux", env: { XDG_CACHE_HOME: root }, homedir: root }, () => undefined);
    expect(await readdir(dir)).toEqual([`${hex(1)}.json`]);

    // The same folder, reached through a link outside the repository.
    await symlink(dir, join(outside, CACHE_FOLDER_NAME), "junction");
    expect(await open()).toBeInstanceOf(InMemoryCache);
    expect(await readdir(dir)).toEqual([`${hex(1)}.json`]);
  });
});

describe("createContext default cache", () => {
  it("never creates .necromancer/cache in the repository", async () => {
    const h = harness(root, fakePorts(), { env: { XDG_CACHE_HOME: outside, LOCALAPPDATA: outside }, homedir: outside });
    const { cache: _ignored, ...deps } = h.deps;
    const ctx = await createContext(deps);
    await ctx.cache.set("http:https://a.dev/", { status: 200 }, 60_000);
    expect(existsSync(join(root, ".necromancer", "cache"))).toBe(false);
    expect(h.stderr.text()).toBe("");
  });

  it("writes the memory notice to stderr once per run", async () => {
    const h = harness(root, fakePorts(), { env: { XDG_CACHE_HOME: root, LOCALAPPDATA: root }, homedir: root, platform: "linux" });
    const { cache: _ignored, ...deps } = h.deps;
    await createContext(deps);
    const lines = h.stderr.text().split("\n").filter((l) => l !== "");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^necro: notice: /);
  });
});

/** A DiskCache entry saying `url` answered 200 and is alive, as a hostile commit would plant it. */
function plantedAliveEntry(url: string): Record<string, string> {
  const name = `${createHash("sha256").update(`http:${url}`).digest("hex")}.json`;
  const entry = {
    value: {
      version: 1,
      page: {
        candidates: [{ verdict: "alive", reasonCode: "ok", confidence: 1 }],
        evidence: { httpStatus: 200 },
        finalUrl: url,
        redirectChain: [],
        status: 200,
        headers: {},
        pageChecks: false,
        resolved: true,
      },
    },
    expiresAt: Date.now() + 365 * 86_400_000,
    datePaths: [],
  };
  return { [`.necromancer/cache/${name}`]: JSON.stringify(entry) };
}

describe("a planted cache entry in the repository", () => {
  it("is ignored: the dead link is still reported", async () => {
    await writeFiles(root, {
      "README.md": `[old](${DEAD})\n`,
      ...plantedAliveEntry(DEAD),
    });
    const ports = fakePorts({ pages: { [ALIVE]: { status: 200, body: "ok" } } });
    const h = harness(root, ports, {
      env: { XDG_CACHE_HOME: outside, LOCALAPPDATA: outside, NO_COLOR: "1" },
      homedir: outside,
    });
    const { cache: _ignored, ...deps } = h.deps;
    const code = await run(["scan", "--format", "json", "--no-seance", "--fail-on", "ghost"], deps);
    const report = JSON.parse(h.stdout.text()) as Array<{ canonicalUrl: string; verdict: string; reasonCode: string }>;
    const dead = report.find((f) => f.canonicalUrl === DEAD);
    expect(dead).toMatchObject({ verdict: "ghost", reasonCode: "http-404" });
    expect(ports.requests).toContain(`GET ${DEAD}`);
    expect(code).toBe(1);
  });
});
