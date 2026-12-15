import type { ServerEnv } from "@/modules/config/env";
import { createMockBackend } from "./mock-backend";
import type { DataBackend } from "./repositories";

export type * from "./models";
export type * from "./repositories";
export { createMockBackend } from "./mock-backend";

/**
 * Select the data backend from configuration.
 * Stage 00: the Supabase adapter is designed (schema, RLS, contracts) but not
 * connected; selecting it fails loudly instead of silently falling back.
 */
export function createDataBackend(env: Pick<ServerEnv, "DATA_BACKEND">): DataBackend {
  if (env.DATA_BACKEND === "supabase") {
    throw new Error(
      "Supabase backend is not implemented in Stage 00. Use DATA_BACKEND=mock. See docs/DATA_MODEL.md.",
    );
  }
  return createMockBackend();
}
