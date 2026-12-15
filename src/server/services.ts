import "server-only";
import { createAIGatewayFromEnv } from "@/modules/ai";
import { parseServerEnv } from "@/modules/config/env";
import { createDataBackend } from "@/modules/data";

/** Composition root: wires modules together from the validated environment. */
export function getServices() {
  const env = parseServerEnv(process.env);
  return {
    env,
    ai: createAIGatewayFromEnv(env),
    data: createDataBackend(env),
  };
}
