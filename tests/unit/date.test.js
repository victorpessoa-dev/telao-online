import { describe, expect, it } from "vitest";
import { formatRegistrationDate } from "@/lib/utils/date";

describe("registration date formatting", () => {
  it("formats valid registration dates for Brazilian readers", () => {
    expect(formatRegistrationDate("2026-01-15T12:00:00.000Z")).toContain("2026");
  });

  it("does not render misleading metadata for absent or invalid dates", () => {
    expect(formatRegistrationDate(null)).toBe("");
    expect(formatRegistrationDate("not-a-date")).toBe("");
  });
});
