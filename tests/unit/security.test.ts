import { beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";

beforeAll(() => { process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64"); });

describe("secret encryption", () => {
  it("round-trips and never stores plaintext", async () => {
    const { encryptSecret, decryptSecret } = await import("@/server/crypto");
    const enc = encryptSecret("sk-ant-test-123");
    expect(enc).not.toContain("sk-ant");
    expect(decryptSecret(enc)).toBe("sk-ant-test-123");
    expect(encryptSecret("x")).not.toBe(encryptSecret("x")); // random IV
  });
  it("rejects tampered ciphertext", async () => {
    const { encryptSecret, decryptSecret } = await import("@/server/crypto");
    const enc = encryptSecret("secret");
    const parts = enc.split(":");
    const last = parts.at(-1)!;
    parts[parts.length - 1] = (last[0] === "A" ? "B" : "A") + last.slice(1);
    expect(() => decryptSecret(parts.join(":"))).toThrow();
  });
});

describe("tenant scoping", () => {
  it("employees only see their own expenses in their organisation", async () => {
    const { buildExpenseWhere } = await import("@/server/expenses/query");
    const ctx = { orgId: "org-1", userId: "user-1", can: (p: string) => p === "expense:read:own" } as never;
    expect(JSON.stringify(buildExpenseWhere(ctx, {}))).toContain('"organizationId":"org-1","ownerId":"user-1"');
  });
  it("finance sees the whole organisation, never another one", async () => {
    const { buildExpenseWhere } = await import("@/server/expenses/query");
    const ctx = { orgId: "org-1", userId: "user-1", can: () => true } as never;
    const w = JSON.stringify(buildExpenseWhere(ctx, { organizationId: "org-2" } as never));
    expect(w).toContain('"organizationId":"org-1"');
    expect(w).not.toContain("org-2");
  });
});

describe("merchant normalisation", () => {
  it("merges legal-suffix variants", async () => {
    const { normalizeMerchant } = await import("@/server/expenses/merchants");
    expect(normalizeMerchant("Maxim's Caterers Limited")).toBe(normalizeMerchant("MAXIM'S CATERERS LTD."));
    expect(normalizeMerchant("海底撈有限公司")).toBe(normalizeMerchant("海底撈"));
  });
});
