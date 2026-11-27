import {
  getZonedNow,
  TimeRemindersService,
} from "../src/time-reminders/time-reminders.service";

describe("TimeRemindersService", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      RESEND_API_KEY: "test-key",
      TIME_REMINDER_FROM_EMAIL: "time@example.com",
      WEB_URL: "https://app.example.com",
      TIME_REMINDER_TIME_ZONE: "America/Vancouver",
    };
  });

  afterEach(() => {
    process.env = originalEnv;
    jest.restoreAllMocks();
  });

  // BC stopped seasonal clock changes in March 2026.
  it("uses Vancouver local time before and after the 2026 move to permanent daylight time", () => {
    expect(getZonedNow(new Date("2026-01-10T00:00:00Z"))).toEqual({
      date: "2026-01-09", hour: 16, weekday: "Fri",
    });
    expect(getZonedNow(new Date("2026-08-10T23:00:00Z"))).toEqual({
      date: "2026-08-10",
      hour: 16,
      weekday: "Mon",
    });
    expect(getZonedNow(new Date("2026-12-09T23:00:00Z"))).toEqual({
      date: "2026-12-09",
      hour: 16,
      weekday: "Wed",
    });
  });

  it("does not query before 4 PM or on weekends", async () => {
    const pool = { query: jest.fn() };
    const service = new TimeRemindersService(pool as never);

    await service.checkAndSend(new Date("2026-08-10T22:59:00Z"));
    await service.checkAndSend(new Date("2026-08-09T23:00:00Z"));

    expect(pool.query).not.toHaveBeenCalled();
  });

  it("sends once to eligible candidates and records delivery", async () => {
    const pool = {
      query: jest
        .fn()
        .mockResolvedValueOnce({
          rows: [{ id: "user-1", email: "worker@example.com", name: "Sam" }],
        })
        .mockResolvedValueOnce({ rowCount: 1, rows: [{ id: "reminder-1" }] })
        .mockResolvedValueOnce({ rowCount: 1, rows: [] }),
    };
    const fetchMock = jest
      .spyOn(global, "fetch")
      .mockResolvedValue({ ok: true } as Response);
    const service = new TimeRemindersService(pool as never);

    await service.checkAndSend(new Date("2026-08-10T23:00:00Z"));

    const candidateSql = pool.query.mock.calls[0][0] as string;
    expect(candidateSql).toContain("u.active = TRUE");
    expect(candidateSql).toContain("u.role IN ('employee', 'contractor')");
    expect(candidateSql).toContain("te.date = $1");
    expect(candidateSql).toContain("r.status = 'sent'");
    const claimSql = pool.query.mock.calls[1][0] as string;
    expect(claimSql).toContain("FROM time_entries te");
    expect(claimSql).toContain("u.active = TRUE");
    expect(claimSql).toContain("te.date = $2::date");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const request = fetchMock.mock.calls[0][1]!;
    expect(request.headers).toMatchObject({
      "Idempotency-Key": "time-entry-reminder/2026-08-10/user-1",
    });
    expect(JSON.parse(request.body as string)).toMatchObject({
      to: ["worker@example.com"],
      text: expect.stringContaining("https://app.example.com/time"),
    });
    expect(pool.query.mock.calls[2][0]).toContain("status = 'sent'");
  });

  it.each(["RESEND_API_KEY", "TIME_REMINDER_FROM_EMAIL", "WEB_URL"])("does not send with missing %s configuration", async (key) => {
    delete process.env[key];
    const pool = { query: jest.fn() };
    await new TimeRemindersService(pool as never).checkAndSend(new Date("2026-08-10T23:00:00Z"));
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("does not email anyone when everyone has entered time", async () => {
    const pool = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    const fetchMock = jest.spyOn(global, "fetch");
    await new TimeRemindersService(pool as never).checkAndSend(new Date("2026-08-10T23:00:00Z"));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips candidates who enter time before their claim or are already claimed", async () => {
    const pool = {
      query: jest.fn()
        .mockResolvedValueOnce({ rows: [{ id: "user-1", email: "worker@example.com", name: "Sam" }] })
        .mockResolvedValueOnce({ rowCount: 0 }),
    };
    const fetchMock = jest.spyOn(global, "fetch");
    await new TimeRemindersService(pool as never).checkAndSend(new Date("2026-08-10T23:00:00Z"));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(pool.query).toHaveBeenCalledTimes(2);
  });

  it("records a failed delivery and reuses the same email key on retry", async () => {
    const candidate = { id: "user-1", email: "worker@example.com", name: "Sam" };
    const pool = { query: jest.fn().mockImplementation(async (sql: string) => {
      if (sql.includes("SELECT u.id, u.email")) return { rows: [candidate] };
      return { rowCount: 1, rows: [] };
    }) };
    const fetchMock = jest.spyOn(global, "fetch")
      .mockResolvedValueOnce({ ok: false, status: 503, text: async () => "Unavailable" } as Response)
      .mockResolvedValueOnce({ ok: true } as Response);
    const service = new TimeRemindersService(pool as never);
    await service.checkAndSend(new Date("2026-08-10T23:00:00Z"));
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining("status = 'failed'"), ["user-1", "2026-08-10", expect.stringContaining("503")]);
    await service.checkAndSend(new Date("2026-08-10T23:01:00Z"));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [first, retry] = fetchMock.mock.calls.map(([, init]) => init!);
    expect(first.headers).toEqual(retry.headers);
    expect(first.body).toEqual(retry.body);
    expect(pool.query).toHaveBeenLastCalledWith(expect.stringContaining("status = 'sent'"), ["user-1", "2026-08-10"]);
  });

  it("does not overlap reminder runs", async () => {
    let complete!: (value: { rows: never[] }) => void;
    const pool = { query: jest.fn().mockReturnValue(new Promise((resolve) => { complete = resolve; })) };
    const service = new TimeRemindersService(pool as never);
    const first = service.checkAndSend(new Date("2026-08-10T23:00:00Z"));
    await service.checkAndSend(new Date("2026-08-10T23:01:00Z"));
    expect(pool.query).toHaveBeenCalledTimes(1);
    complete({ rows: [] });
    await first;
  });

});
