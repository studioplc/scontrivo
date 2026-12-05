import { describe, expect, it } from "vitest";
import { rangeQuery, resolveRange } from "@/components/shell/period";

const NOW = new Date("2026-12-05T10:00:00Z");
const ymd = (d: Date) => d.toISOString().slice(0, 10);

describe("custom period (start / end dates)", () => {
  it("uses both dates, end date included", () => {
    const r = resolveRange({ from: "2026-03-01", to: "2026-03-31", period: "ytd" }, "this-month", NOW);
    expect(r.id).toBe("custom");
    expect(ymd(r.from)).toBe("2026-03-01");
    expect(ymd(r.to)).toBe("2026-04-01"); // [from, to)
    expect(r.label).toBe("1 mars – 31 mars 2026");
  });

  it("swaps inverted dates and labels across years", () => {
    const r = resolveRange({ from: "2026-01-15", to: "2025-11-02" }, "this-month", NOW);
    expect(ymd(r.from)).toBe("2025-11-02");
    expect(r.label).toBe("2 nov. 2025 – 15 janv. 2026");
  });

  it("accepts an open-ended range", () => {
    const since = resolveRange({ from: "2026-06-01" }, "this-month", NOW);
    expect(since.label).toBe("Depuis le 1 juin 2026");
    expect(ymd(since.to)).toBe("2026-12-06");
    expect(resolveRange({ to: "2026-02-28" }, "this-month", NOW).label).toBe("Jusqu’au 28 févr. 2026");
  });

  it("ignores malformed dates and falls back to the period", () => {
    expect(resolveRange({ from: "hier", period: "last-month" }, "this-month", NOW).id).toBe("last-month");
    expect(resolveRange({}, "ytd", NOW).id).toBe("ytd");
  });

  it("rebuilds the query string for links", () => {
    expect(rangeQuery(resolveRange({ from: "2026-03-01", to: "2026-03-31" }, "ytd", NOW))).toBe("from=2026-03-01&to=2026-03-31");
    expect(rangeQuery(resolveRange({ period: "ytd" }, "this-month", NOW))).toBe("period=ytd");
  });
});
