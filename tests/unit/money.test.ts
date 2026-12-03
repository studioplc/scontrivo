import { describe, expect, it } from "vitest";
import { dec, roundMoney, currencyDecimals, formatMoney } from "@/lib/money";

describe("money", () => {
  it("uses exact decimal arithmetic (no float drift)", () => {
    expect(dec("0.1").plus("0.2").toString()).toBe("0.3");
    expect(dec("1234.5678").mul("7.8231").toFixed(4)).toBe("9658.1474");
  });
  it("knows ISO 4217 minor units", () => {
    expect(currencyDecimals("HKD")).toBe(2);
    expect(currencyDecimals("JPY")).toBe(0);
    expect(currencyDecimals("KWD")).toBe(3);
  });
  it("rounds half-up per currency", () => {
    expect(roundMoney("10.005", "HKD").toString()).toBe("10.01");
    expect(roundMoney("1234.5", "JPY").toString()).toBe("1235");
  });
  it("treats empty values as zero", () => {
    expect(dec(null).toString()).toBe("0");
    expect(dec("").toString()).toBe("0");
  });
  it("formats in French with the currency code and no-break spaces", () => {
    expect(formatMoney("1234.5", "HKD")).toBe("1\u00a0234,50\u00a0HKD");
    expect(formatMoney("1234.5", "HKD")).toContain("HKD");
  });
});
