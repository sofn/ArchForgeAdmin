import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  cookieSet,
  cookieGet,
  cookieRemove,
  storageSet,
  storageGet,
  storageRemove,
  sessionSet,
  sessionGet,
  sessionRemove,
  user
} = vi.hoisted(() => ({
  cookieSet: vi.fn(),
  cookieGet: vi.fn(),
  cookieRemove: vi.fn(),
  storageSet: vi.fn(),
  storageGet: vi.fn(),
  storageRemove: vi.fn(),
  sessionSet: vi.fn(),
  sessionGet: vi.fn(),
  sessionRemove: vi.fn(),
  user: { permissions: [] as string[], isRemembered: false }
}));

vi.mock("js-cookie", () => ({
  default: { set: cookieSet, get: cookieGet, remove: cookieRemove }
}));
vi.mock("@/store/modules/user", () => ({
  useUserStoreHook: () => ({
    get isRemembered() {
      return user.isRemembered;
    },
    loginDay: 7,
    SET_PASSWORD_CHANGE_REQUIRED: vi.fn(),
    SET_AVATAR: vi.fn(),
    SET_USERNAME: vi.fn(),
    SET_NICKNAME: vi.fn(),
    SET_ROLES: vi.fn(),
    SET_PERMS: vi.fn(),
    get permissions() {
      return user.permissions;
    }
  })
}));
vi.mock("@pureadmin/utils", () => ({
  storageLocal: () => ({
    getItem: storageGet,
    setItem: storageSet,
    removeItem: storageRemove
  }),
  storageSession: () => ({
    getItem: sessionGet,
    setItem: sessionSet,
    removeItem: sessionRemove
  }),
  isString: (v: unknown) => typeof v === "string",
  isIncludeAllChildren: vi.fn()
}));

import {
  getToken,
  setToken,
  TokenKey,
  multipleTabsKey,
  hasAnyPerm
} from "./auth";

describe("setToken cookies", () => {
  beforeEach(() => {
    cookieSet.mockClear();
  });

  const login = {
    accessToken: "at",
    refreshToken: "rt",
    expires: new Date(Date.now() + 3_600_000).toISOString(),
    username: "admin",
    roles: ["admin"]
  };

  it("pins SameSite=Strict on the token cookie and the multi-tab marker", () => {
    setToken(login);

    const attrsOf = (name: string) =>
      cookieSet.mock.calls.find(call => call[0] === name)?.[2];
    expect(attrsOf(TokenKey)).toMatchObject({ sameSite: "strict" });
    expect(attrsOf(multipleTabsKey)).toMatchObject({ sameSite: "strict" });
  });

  // the two protocols are pinned explicitly — re-deriving the expectation from window.location (as before) would
  // mirror the implementation and pass whatever it does
  it("does not mark the cookie Secure over plain HTTP, so local dev keeps working", () => {
    withUrl("http://localhost:8848/", () => setToken(login));

    const attrs = cookieSet.mock.calls.find(call => call[0] === TokenKey)?.[2];
    expect(attrs.secure).toBe(false);
  });

  it("marks the cookie Secure over HTTPS", () => {
    withUrl("https://admin.example.com/", () => setToken(login));

    const attrs = cookieSet.mock.calls.find(call => call[0] === TokenKey)?.[2];
    expect(attrs.secure).toBe(true);
  });

  it("keeps the session cookie expiry derived from the token", () => {
    setToken(login);

    const attrs = cookieSet.mock.calls.find(call => call[0] === TokenKey)?.[2];
    expect(attrs.expires).toBeGreaterThan(0);
    expect(attrs.expires).toBeLessThan(1);
  });
});

describe("hasAnyPerm (direct-URL guard for static pages)", () => {
  it("lets a page without requirements through", () => {
    user.permissions = [];
    expect(hasAnyPerm(undefined)).toBe(true);
  });

  it("needs only one of the listed permissions", () => {
    user.permissions = ["meta-table:edit"];
    expect(hasAnyPerm(["meta-table:add", "meta-table:edit"])).toBe(true);
  });

  it("refuses a user holding none of them", () => {
    user.permissions = ["system:user:list"];
    expect(hasAnyPerm(["meta-table:add", "meta-table:edit"])).toBe(false);
  });

  it("honours the super-admin wildcard", () => {
    user.permissions = ["*"];
    expect(hasAnyPerm(["meta-table:add"])).toBe(true);
  });
});

describe("getToken corrupted cookie recovery (H18) & session storage policy (M16)", () => {
  it("clears malformed token cookie and falls back safely instead of throwing", () => {
    cookieGet.mockReturnValueOnce("{broken-json");
    sessionGet.mockReturnValueOnce(null);
    storageGet.mockReturnValueOnce(null);

    expect(getToken()).toBeNull();
    expect(cookieRemove).toHaveBeenCalledWith(TokenKey);
  });

  it("stores refreshToken in sessionStorage when isRemembered is false and localStorage when true", () => {
    storageSet.mockClear();
    sessionSet.mockClear();
    storageRemove.mockClear();
    sessionRemove.mockClear();

    user.isRemembered = false;
    setToken({
      accessToken: "at",
      refreshToken: "rt",
      expires: new Date(Date.now() + 60_000).toISOString(),
      username: "admin",
      roles: ["admin"]
    });
    expect(sessionSet).toHaveBeenCalled();
    expect(storageSet).not.toHaveBeenCalled();
    expect(storageRemove).toHaveBeenCalled();

    storageSet.mockClear();
    sessionSet.mockClear();
    user.isRemembered = true;
    setToken({
      accessToken: "at",
      refreshToken: "rt",
      expires: new Date(Date.now() + 60_000).toISOString(),
      username: "admin",
      roles: ["admin"]
    });
    expect(storageSet).toHaveBeenCalled();
    expect(sessionRemove).toHaveBeenCalled();
    user.isRemembered = false;
  });
});

function withUrl(url: string, run: () => void) {
  const previous = window.location.href;
  (
    window as unknown as { happyDOM: { setURL(u: string): void } }
  ).happyDOM.setURL(url);
  try {
    run();
  } finally {
    (
      window as unknown as { happyDOM: { setURL(u: string): void } }
    ).happyDOM.setURL(previous);
  }
}

describe("password lifecycle metadata", () => {
  it("persists the required flag and refuses missing credentials before writing cookies", () => {
    sessionSet.mockClear();
    user.isRemembered = false;
    setToken({
      accessToken: "at",
      refreshToken: "rt",
      expires: "",
      username: "admin",
      roles: [],
      passwordChangeRequired: true
    });
    expect(sessionSet).toHaveBeenCalledWith(
      "user-info",
      expect.objectContaining({ passwordChangeRequired: true })
    );
    cookieSet.mockClear();
    expect(() =>
      setToken({ accessToken: "", refreshToken: "rt", expires: "" })
    ).toThrow("登录令牌缺失");
    expect(cookieSet).not.toHaveBeenCalled();
  });
});
