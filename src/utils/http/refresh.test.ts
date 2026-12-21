import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";
import { HttpResponse, http as mswHttp } from "msw";
import { setupServer } from "msw/node";
import type { ApiResponse } from "@/utils/http/types.d";

const { tokenState, handRefreshToken, logOut } = vi.hoisted(() => ({
  tokenState: {
    current: null as {
      accessToken?: string;
      refreshToken?: string;
      expires?: number;
    } | null
  },
  handRefreshToken: vi.fn(),
  logOut: vi.fn()
}));

vi.mock("@/plugins/i18n", () => ({
  $t: (key: string) => key,
  transformI18n: (key: unknown) => key,
  i18n: { global: { locale: "zh" } }
}));
vi.mock("@/utils/message", () => ({ message: vi.fn() }));
vi.mock("@/utils/auth", () => ({
  getToken: () => tokenState.current,
  formatToken: (t: string) => `Bearer ${t}`
}));
vi.mock("@/store/modules/user", () => ({
  useUserStoreHook: () => ({
    handRefreshToken,
    logOut
  })
}));

import {
  http as PureHttp,
  isAccessTokenExpired,
  refreshAccessToken
} from "@/utils/http";

const server = setupServer();

beforeAll(() => server.listen());
beforeEach(() => {
  tokenState.current = null;
  handRefreshToken.mockReset();
  logOut.mockReset();
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("PureHttp 401 refresh & edge guards (H18)", () => {
  const withTestBase = { baseURL: "http://archforge.test" };

  it("treats missing accessToken or NaN expires as expired", () => {
    expect(isAccessTokenExpired(null)).toBe(true);
    expect(
      isAccessTokenExpired({
        accessToken: "",
        refreshToken: "rt",
        expires: Date.now() + 60_000
      })
    ).toBe(true);
    expect(
      isAccessTokenExpired({
        accessToken: "at",
        refreshToken: "rt",
        expires: Number.NaN
      })
    ).toBe(true);
    expect(
      isAccessTokenExpired({
        accessToken: "at",
        refreshToken: "rt",
        expires: Date.now() + 60_000
      })
    ).toBe(false);
  });

  it("does not deadlock when refreshAccessToken is called without a refreshToken", async () => {
    tokenState.current = null;
    await expect(refreshAccessToken()).rejects.toThrow("Missing refresh token");
    expect(logOut).toHaveBeenCalledWith({ remote: false });

    // Subsequent valid refresh succeeds (proves refreshPromise was not wedged)
    tokenState.current = {
      accessToken: "old",
      refreshToken: "rt-1",
      expires: Date.now() - 1000
    };
    handRefreshToken.mockResolvedValueOnce({
      data: { accessToken: "new-at" }
    });
    await expect(refreshAccessToken()).resolves.toBe("new-at");
  });

  it("refreshes once and retries when a protected endpoint responds 401", async () => {
    let calls = 0;
    server.use(
      mswHttp.get("*/admin/cms/article", ({ request }) => {
        calls += 1;
        if (request.headers.get("authorization") === "Bearer revoked-at") {
          return HttpResponse.json(
            { status: 401, detail: "令牌无效" },
            { status: 401 }
          );
        }
        return HttpResponse.json({
          code: 0,
          message: "ok",
          data: { ok: true }
        });
      })
    );

    tokenState.current = {
      accessToken: "revoked-at",
      refreshToken: "rt-valid",
      expires: Date.now() + 60_000
    };
    handRefreshToken.mockImplementationOnce(async () => {
      tokenState.current = {
        accessToken: "refreshed-at",
        refreshToken: "rt-next",
        expires: Date.now() + 60_000
      };
      return { data: { accessToken: "refreshed-at" } };
    });

    const res = await PureHttp.request<ApiResponse<{ ok: boolean }>>(
      "get",
      "/admin/cms/article",
      {},
      withTestBase
    );
    expect(calls).toBe(2);
    expect(handRefreshToken).toHaveBeenCalledTimes(1);
    expect(res.data.ok).toBe(true);
  });

  it("logs out and stops retrying if the retried request also returns 401", async () => {
    let calls = 0;
    server.use(
      mswHttp.get("*/admin/cms/article", () => {
        calls += 1;
        return HttpResponse.json(
          { status: 401, detail: "依然无效" },
          { status: 401 }
        );
      })
    );

    tokenState.current = {
      accessToken: "revoked-at",
      refreshToken: "rt-valid",
      expires: Date.now() + 60_000
    };
    handRefreshToken.mockResolvedValueOnce({
      data: { accessToken: "still-bad" }
    });

    await expect(
      PureHttp.request("get", "/admin/cms/article", {}, withTestBase)
    ).rejects.toThrow();
    expect(calls).toBe(2);
    expect(logOut).toHaveBeenCalledWith({ remote: false });
  });
});
