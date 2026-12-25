/**
 * Scheduler — global and per-host concurrency control.
 *
 * `Scheduler.run(host, fn)` wraps a single network attempt:
 *   - Acquires a per-host semaphore permit (default 2, keyed by eTLD+1).
 *   - Then acquires a global semaphore permit (default 16). In this order, a
 *     call that waits for its own host holds no global permit, so one slow
 *     host cannot block the others.
 *   - For `host = 'web.archive.org'`: delegates to the process-wide
 *     WaybackSlot instead of the per-host semaphore so the 1-concurrent /
 *     2 s gap / 429-backoff policy is enforced.
 *   - Calls `fn()`.
 *   - Releases both permits when `fn` settles.
 *
 * Backoff sleeps for retries happen OUTSIDE the permit; the caller's retry
 * loop calls `run()` fresh for each attempt.
 */

import { Semaphore } from "./semaphore.js";
import { getWaybackSlot, WaybackSlot } from "./wayback-slot.js";

export { WaybackSlot };
export { getWaybackSlot };
export { resetWaybackSlotForTesting } from "./wayback-slot.js";

const WAYBACK_HOST = "web.archive.org";

export interface SchedulerOptions {
  globalConcurrency?: number;  // default 16
  perHostConcurrency?: number; // default 2
}

export class Scheduler {
  private globalSemaphore: Semaphore;
  private hostSemaphores: Map<string, Semaphore>;
  private perHostConcurrency: number;

  constructor(options?: SchedulerOptions) {
    this.globalSemaphore = new Semaphore(options?.globalConcurrency ?? 16);
    this.hostSemaphores = new Map();
    this.perHostConcurrency = options?.perHostConcurrency ?? 2;
  }

  /**
   * Wraps exactly one network attempt.
   *
   * @param host  The eTLD+1 for ordinary hosts; `'web.archive.org'` for Wayback.
   * @param fn    The network function to call under the acquired permits.
   */
  async run<T>(host: string, fn: () => Promise<T>): Promise<T> {
    if (host === WAYBACK_HOST) {
      // Wayback traffic goes through the process-wide WaybackSlot (which has
      // its own 1-permit semaphore plus the 2-second gap enforcement) AND the
      // global semaphore.
      return getWaybackSlot().run(fn, this.globalSemaphore);
    }

    // Ordinary host: acquire per-host + global permits.
    const hostSemaphore = this.getOrCreateHostSemaphore(host);

    await hostSemaphore.acquire();
    try {
      await this.globalSemaphore.acquire();
      try {
        return await fn();
      } finally {
        this.globalSemaphore.release();
      }
    } finally {
      hostSemaphore.release();
    }
  }

  private getOrCreateHostSemaphore(host: string): Semaphore {
    let sem = this.hostSemaphores.get(host);
    if (!sem) {
      sem = new Semaphore(this.perHostConcurrency);
      this.hostSemaphores.set(host, sem);
    }
    return sem;
  }
}
