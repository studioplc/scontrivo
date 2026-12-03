import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db", () => ({ db: {} }));
const { decideMerchantCategory } = await import("@/server/expenses/rules");

const fix = (categoryId: string) => ({ categoryId, manual: true });
const ok = (categoryId: string) => ({ categoryId, manual: false });

describe("supplier → category learning", () => {
  it("learns from a single correction", () => {
    expect(decideMerchantCategory([fix("travel")])).toMatchObject({ categoryId: "travel", corrections: 1 });
  });

  it("never learns from validations of AI guesses alone", () => {
    expect(decideMerchantCategory([ok("meals"), ok("meals"), ok("meals")])).toBeNull();
  });

  it("combines corrections and confirmations", () => {
    expect(decideMerchantCategory([fix("software"), ok("software"), ok("software"), ok("office")])).toMatchObject({ categoryId: "software", share: 4 / 5 });
  });

  it("stays silent for an ambiguous supplier", () => {
    // one deliberate exception against an established habit: no 'always' rule either way
    expect(decideMerchantCategory([fix("meals"), ok("office"), ok("office"), ok("office")])).toBeNull();
    expect(decideMerchantCategory([fix("meals"), fix("travel")])).toBeNull();
  });

  it("follows a lasting change of habit (recent evidence first, bounded window)", () => {
    const recent = Array.from({ length: 30 }, () => fix("travel"));
    const old = Array.from({ length: 30 }, () => fix("meals"));
    expect(decideMerchantCategory([...recent, ...old])?.categoryId).toBe("travel");
  });
});
