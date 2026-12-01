import { roundedTimeSpendCents } from "../../web/src/lib/rounded-time-spend";

describe("invoice-aligned budget spend", () => {
  it("rounds each billable entry up before totaling, rather than rounding the project total", () => {
    const entries = [
      { userId: "person", hours: 0.1, billable: true },
      { userId: "person", hours: 0.1, billable: true },
      { userId: "person", hours: 0.5, billable: true },
      { userId: "person", hours: 3, billable: false },
    ];
    expect(roundedTimeSpendCents(entries, { person: 10000 })).toBe(15000);
  });

  it("prices different employees separately, including fractional-cent invoice lines", () => {
    const entries = [
      { userId: "one", hours: 0.25, billable: true },
      { userId: "two", hours: 0.25, billable: true },
    ];
    expect(roundedTimeSpendCents(entries, { one: 1001, two: 2001 })).toBe(1502);
  });

  it("rounds cents once per employee rather than once per time entry", () => {
    const entries = [
      { userId: "one", hours: 0.25, billable: true },
      { userId: "one", hours: 0.25, billable: true },
    ];
    expect(roundedTimeSpendCents(entries, { one: 1001 })).toBe(1001);
  });
});
