/**
 * Milliseconds of processor time this thread has used. Unlike elapsed time, it
 * does not count the time a busy machine spends on other work, so a limit on
 * it fails for slow code and not for a loaded machine.
 */
export function cpuTimeMs(): number {
  const { user, system } = process.threadCpuUsage();
  return (user + system) / 1000;
}
