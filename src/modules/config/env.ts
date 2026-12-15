import { z } from "@/modules/config/zod";

/**
 * Server-side environment schema. All values are optional in Stage 00:
 * the app runs fully offline with the mock AI provider and mock data backend.
 * Never log the parsed object — it may contain secrets.
 */
const booleanString = z
  .enum(["true", "false"])
  .optional()
  .transform((v) => v === "true");

export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  AI_DEFAULT_PROVIDER: z.enum(["mock", "ollama", "openai", "anthropic"]).default("mock"),
  AI_ALLOW_PAID_CALLS: booleanString,

  OPENAI_API_KEY: z.string().min(1).optional(),
  OPENAI_MODEL: z.string().min(1).optional(),
  ANTHROPIC_API_KEY: z.string().min(1).optional(),
  ANTHROPIC_MODEL: z.string().min(1).optional(),
  OLLAMA_BASE_URL: z.url().default("http://localhost:11434"),
  OLLAMA_MODEL: z.string().min(1).optional(),

  DATA_BACKEND: z.enum(["mock", "supabase"]).default("mock"),
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  // Treat empty strings (common in copied .env files) as "unset".
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, v]) => v !== undefined && v !== ""),
  );
  const result = serverEnvSchema.safeParse(cleaned);
  if (!result.success) {
    // Report only variable names, never values.
    const names = [...new Set(result.error.issues.map((i) => i.path.join(".")))];
    throw new Error(`Invalid environment variables: ${names.join(", ")}`);
  }
  const env = result.data;
  if (env.DATA_BACKEND === "supabase" && (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY)) {
    throw new Error(
      "Invalid environment variables: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY (required when DATA_BACKEND=supabase)",
    );
  }
  return env;
}
