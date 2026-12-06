import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type ResponseBody = Record<string, unknown>;

function createResponse() {
  let statusCode = 0;
  let body: ResponseBody | undefined;

  return {
    response: {
      status(code: number) {
        statusCode = code;
        return {
          json(value: unknown) {
            body = value as ResponseBody;
          },
        };
      },
      setHeader: vi.fn(),
    },
    result: () => ({ statusCode, body }),
  };
}

describe("Supabase keep-alive", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("CRON_SECRET", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("accepts a Vercel cron request when CRON_SECRET is not configured", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]", { status: 200 }));
    const { default: handler } = await import("./supabase-keepalive");
    const { response, result } = createResponse();

    await handler({ method: "GET", headers: { "user-agent": "vercel-cron/1.0" } }, response);

    expect(result().statusCode).toBe(200);
    expect(result().body?.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("rejects an unauthenticated public request", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const { default: handler } = await import("./supabase-keepalive");
    const { response, result } = createResponse();

    await handler({ method: "GET", headers: {} }, response);

    expect(result()).toEqual({ statusCode: 401, body: { error: "Unauthorized" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
