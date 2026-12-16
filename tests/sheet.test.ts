import { describe, expect, it } from "vitest";
import { SHEET_COLUMNS } from "@/lib/constants";
import { buildSheetValues, toCsv } from "@/lib/sheet";

describe("sheet columns", () => {
  it("keeps the agreed column order and neutralises formula cells", () => {
    const values = buildSheetValues({
      receivedAt: new Date("2026-12-16T10:00:00.000Z"),
      leadNo: "NL-1042",
      name: "=Ayesha",
      email: "ayesha@example.com",
      phone: "",
      company: "",
      service: "Full home interior",
      budget: "PKR 2.5–4M",
      message: "Ground floor before March.",
      source: "website_form",
      status: "new",
      ownerName: "Sara Khan",
      nextFollowUpAt: null,
    });
    expect(Object.keys(values)).toEqual([...SHEET_COLUMNS]);
    const csv = toCsv([values]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.split("\r\n")[0]).toContain('"Lead ID"');
    expect(csv).toContain(`"'=Ayesha"`);
    expect(csv).toContain("Website form");
    expect(csv).toContain("New");
  });
});
