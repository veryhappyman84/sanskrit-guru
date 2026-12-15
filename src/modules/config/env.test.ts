import { describe, expect, it } from "vitest";
import { parseServerEnv } from "./env";

describe("server env", () => {
  it("has safe offline defaults", () => {
    const env = parseServerEnv({});
    expect(env.AI_DEFAULT_PROVIDER).toBe("mock");
    expect(env.AI_ALLOW_PAID_CALLS).toBe(false);
    expect(env.DATA_BACKEND).toBe("mock");
    expect(env.OLLAMA_BASE_URL).toBe("http://localhost:11434");
  });

  it("treats empty strings as unset", () => {
    const env = parseServerEnv({ OPENAI_API_KEY: "", AI_DEFAULT_PROVIDER: "" });
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.AI_DEFAULT_PROVIDER).toBe("mock");
  });

  it("only enables paid calls for the exact string 'true'", () => {
    expect(parseServerEnv({ AI_ALLOW_PAID_CALLS: "true" }).AI_ALLOW_PAID_CALLS).toBe(true);
    expect(() => parseServerEnv({ AI_ALLOW_PAID_CALLS: "yes" })).toThrow(/AI_ALLOW_PAID_CALLS/);
  });

  it("reports invalid variable names without leaking values", () => {
    const secret = "sk-super-secret-value";
    try {
      parseServerEnv({ AI_DEFAULT_PROVIDER: secret });
      expect.unreachable();
    } catch (e) {
      expect(String(e)).toContain("AI_DEFAULT_PROVIDER");
      expect(String(e)).not.toContain(secret);
    }
  });

  it("requires Supabase URL and anon key when DATA_BACKEND=supabase", () => {
    expect(() => parseServerEnv({ DATA_BACKEND: "supabase" })).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
  });
});
