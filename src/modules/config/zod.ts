/**
 * zod 4 probes `new Function("")` to enable its JIT fast path. In the browser this
 * is blocked by our Content-Security-Policy (no 'unsafe-eval') and reported as an
 * enforced violation. Jitless mode skips the probe; validation results are identical.
 * Import this module before defining any schema.
 */
import { z } from "zod";

z.config({ jitless: true });

export { z };
