import { describe, expect, it } from "vitest";
import { addBusinessDays, dateAtPkt, pktLocalInputToDate } from "@/lib/business-days";

describe("Pakistan business days", () => {
  it("counts weekdays and lands at 17:00 PKT", () => {
    const wednesday = dateAtPkt(2026, 11, 16, 15, 0);
    expect(addBusinessDays(wednesday, 1).toISOString()).toBe(
      dateAtPkt(2026, 11, 17, 17, 0).toISOString(),
    );
    expect(addBusinessDays(wednesday, 2).toISOString()).toBe(
      dateAtPkt(2026, 11, 18, 17, 0).toISOString(),
    );
  });

  it("skips Saturday and Sunday", () => {
    const friday = dateAtPkt(2026, 11, 18, 18, 30);
    const saturday = dateAtPkt(2026, 11, 19, 11, 0);
    expect(addBusinessDays(friday, 1).toISOString()).toBe(
      dateAtPkt(2026, 11, 21, 17, 0).toISOString(),
    );
    expect(addBusinessDays(saturday, 1).toISOString()).toBe(
      dateAtPkt(2026, 11, 21, 17, 0).toISOString(),
    );
  });

  it("reads a datetime-local value as PKT", () => {
    expect(pktLocalInputToDate("2026-12-17T17:00")?.toISOString()).toBe(
      dateAtPkt(2026, 11, 17, 17, 0).toISOString(),
    );
    expect(pktLocalInputToDate("nope")).toBeNull();
  });
});
