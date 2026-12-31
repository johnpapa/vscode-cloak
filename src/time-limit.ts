import { runInNewContext } from 'vm';

/**
 * Runs `action`, and gives up after `timeout` milliseconds. A regular expression can take forever,
 * and only code that `vm` started can be stopped. Without a result, returns undefined.
 */
export function runWithLimit<T>(action: () => T, timeout: number): T | undefined {
  try {
    return runInNewContext('action()', { action }, { timeout });
  } catch (err) {
    if ((err as { code?: string }).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') {
      return undefined;
    }
    throw err;
  }
}
