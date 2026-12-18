import { beforeEach, describe, expect, it, vi } from "vitest";

// GET /api/live/messages: the small fingerprint Messages asks for, so the page is fetched again
// only when a text, call or conversation changed (owner, 2026-12-18: cut Vercel's cost).

const user = vi.fn();
const company = vi.fn();
/** The newest updated_at per table, and how many conversations; what each query asked for. */
let latest: Record<string, string | undefined> = {};
let conversations = 0;
let failing: string | null = null;
const asked: { table: string; filters: [string, unknown][] }[] = [];

vi.mock("@/lib/auth", () => ({
  ACTIVE_COMPANY_COOKIE: "company",
  getUser: async () => user(),
}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (company() ? { value: company() } : undefined) }),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    from(table: string) {
      const query = { table, filters: [] as [string, unknown][] };
      asked.push(query);
      const chain = {
        select: () => chain,
        eq: (column: string, value: unknown) => (query.filters.push([column, value]), chain),
        order: () => chain,
        limit: async () =>
          failing === table
            ? { data: null, count: null, error: { message: "down" } }
            : {
                data: latest[table] ? [{ updated_at: latest[table] }] : [],
                count: table === "conversation" ? conversations : null,
                error: null,
              },
      };
      return chain;
    },
  }),
}));

const { GET } = await import("../src/app/api/live/messages/route");
const CONVERSATION = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
const SHOP = "0190a1b2-c3d4-7e5f-8a9b-000000000001";
const token = async (query = "") => {
  const res = await GET(new Request(`https://sundeckpro.test/api/live/messages${query}`));
  return { status: res.status, body: (await res.json()) as { token?: string }, res };
};

describe("GET /api/live/messages", () => {
  beforeEach(() => {
    user.mockReset().mockResolvedValue({ id: "u1" });
    company.mockReset().mockReturnValue(SHOP);
    latest = { conversation: "2026-12-18T10:00:00Z" };
    conversations = 3;
    failing = null;
    asked.length = 0;
  });

  it("refuses signed-out visitors and a bad conversation id", async () => {
    user.mockResolvedValue(null);
    expect((await token()).status).toBe(401);
    user.mockResolvedValue({ id: "u1" });
    expect((await token("?conversation=abc")).status).toBe(400);
    expect(asked).toHaveLength(0);
  });

  it("the list's fingerprint changes with a new or changed conversation, in the open shop", async () => {
    const first = await token();
    expect(first.status).toBe(200);
    expect(first.res.headers.get("cache-control")).toBe("no-store");
    expect(asked.map((q) => q.table)).toEqual(["conversation"]);
    expect(asked[0].filters).toEqual([["company_id", SHOP]]);
    latest.conversation = "2026-12-18T10:00:05Z";
    const second = await token();
    expect(second.body.token).not.toBe(first.body.token);
    conversations = 4;
    expect((await token()).body.token).not.toBe(second.body.token);
  });

  it("an open conversation's also changes with a text's delivery or a call's transcript", async () => {
    const first = (await token(`?conversation=${CONVERSATION}`)).body.token;
    expect(asked.map((q) => q.table).sort()).toEqual(["call_log", "conversation", "text_message"]);
    for (const q of asked.filter((q) => q.table !== "conversation"))
      expect(q.filters).toEqual([["conversation_id", CONVERSATION]]);
    latest.text_message = "2026-12-18T10:00:07Z";
    const second = (await token(`?conversation=${CONVERSATION}`)).body.token;
    expect(second).not.toBe(first);
    latest.call_log = "2026-12-18T10:00:09Z";
    expect((await token(`?conversation=${CONVERSATION}`)).body.token).not.toBe(second);
  });

  it("asks again later when the database doesn't answer", async () => {
    failing = "text_message";
    expect((await token(`?conversation=${CONVERSATION}`)).status).toBe(503);
  });
});
