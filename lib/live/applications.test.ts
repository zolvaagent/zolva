import { describe, expect, it } from "vitest";

import { applicationMessage, parseApplication } from "./applications";

const valid = { residence: "de", notUsPerson: true, venue: "spot", capitalUsd: "150.456", contact: " @someone ", note: "", termsAccepted: true, riskAccepted: true };

describe("parseApplication", () => {
  it("accepts a complete form and cleans it", () => {
    expect(parseApplication(valid)).toEqual({
      ok: true,
      value: { residence: "DE", notUsPerson: true, venue: "spot", capitalUsd: 150.46, contact: "@someone", note: null, termsAccepted: true, riskAccepted: true },
    });
  });

  it("refuses the countries real money is not offered in, the same list as the live geo block", () => {
    for (const residence of ["US", "GB", "SG", "CN", "RU", "IR"]) expect(parseApplication({ ...valid, residence })).toMatchObject({ ok: false });
  });

  it("needs every box ticked", () => {
    expect(parseApplication({ ...valid, notUsPerson: false })).toMatchObject({ ok: false });
    expect(parseApplication({ ...valid, termsAccepted: "true" })).toMatchObject({ ok: false });
    expect(parseApplication({ ...valid, riskAccepted: undefined })).toMatchObject({ ok: false });
  });

  it("refuses an unknown venue, a bad country code and a capital under $10", () => {
    expect(parseApplication({ ...valid, venue: "options" })).toMatchObject({ ok: false });
    expect(parseApplication({ ...valid, residence: "Germany" })).toMatchObject({ ok: false });
    expect(parseApplication({ ...valid, capitalUsd: 5 })).toMatchObject({ ok: false });
    expect(parseApplication(null)).toMatchObject({ ok: false });
  });

  it("strips control characters and caps the free text", () => {
    const parsed = parseApplication({ ...valid, contact: "a\nb", note: "x".repeat(900) });
    expect(parsed.ok && parsed.value.contact).toBe("a b");
    expect(parsed.ok && parsed.value.note?.length).toBe(500);
  });
});

describe("applicationMessage", () => {
  it("says when the IP country differs from the declared one, and how to approve", () => {
    const parsed = parseApplication(valid);
    if (!parsed.ok) throw new Error("expected a valid form");
    const text = applicationMessage("0xabc", parsed.value, "FR");
    expect(text).toContain("Lives in: DE (IP says FR)");
    expect(text).toContain("npm run live:approve -- 0xabc");
  });
});
