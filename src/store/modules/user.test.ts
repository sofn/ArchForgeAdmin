import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const {
  logoutApiMock,
  loginMock,
  verifyMock,
  setTokenMock,
  profileMock,
  getTokenMock,
  removeTokenMock,
  resetRouterMock,
  pushMock,
  handleTagsMock,
  storageRemoveMock
} = vi.hoisted(() => ({
  logoutApiMock: vi.fn(),
  loginMock: vi.fn(),
  verifyMock: vi.fn(),
  setTokenMock: vi.fn(),
  profileMock: vi.fn(),
  getTokenMock: vi.fn(),
  removeTokenMock: vi.fn(),
  resetRouterMock: vi.fn(),
  pushMock: vi.fn(),
  handleTagsMock: vi.fn(),
  storageRemoveMock: vi.fn()
}));

vi.mock("@/api/user", () => ({
  getLogin: loginMock,
  verifyTotpLogin: verifyMock,
  refreshTokenApi: vi.fn(),
  logoutApi: logoutApiMock
}));
vi.mock("@/utils/auth", () => ({
  userKey: "user-info",
  getStoredUserInfo: () => null,
  getToken: getTokenMock,
  setToken: setTokenMock,
  updatePasswordChangeRequired: vi.fn(),
  removeToken: removeTokenMock
}));
vi.mock("./multiTags", () => ({
  useMultiTagsStoreHook: () => ({ handleTags: handleTagsMock })
}));
vi.mock("../utils", () => ({
  store: null,
  router: { push: pushMock },
  resetRouter: resetRouterMock,
  routerArrays: [],
  storageLocal: () => ({ getItem: () => null, removeItem: storageRemoveMock })
}));

vi.mock("@/api/profile", () => ({ getMyProfile: profileMock }));

import { useUserStore } from "./user";

describe("useUserStore.logOut", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("calls backend logout with refreshToken and clears local session", async () => {
    getTokenMock.mockReturnValue({
      accessToken: "acc-1",
      refreshToken: "ref-1",
      expires: Date.now() + 60_000
    });
    logoutApiMock.mockResolvedValue({ code: 0, data: true });

    const userStore = useUserStore();
    userStore.SET_AVATAR("https://cdn.example/a.png");
    userStore.SET_NICKNAME("Admin");
    userStore.SET_USERNAME("admin");
    userStore.SET_ROLES(["admin"]);
    userStore.SET_PERMS(["*"]);

    await userStore.logOut();

    expect(logoutApiMock).toHaveBeenCalledWith({ refreshToken: "ref-1" });
    expect(removeTokenMock).toHaveBeenCalledTimes(1);
    expect(storageRemoveMock).toHaveBeenCalledWith("async-routes");
    expect(resetRouterMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/login");
    expect(userStore.avatar).toBe("");
    expect(userStore.nickname).toBe("");
    expect(userStore.username).toBe("");
    expect(userStore.roles).toEqual([]);
    expect(userStore.permissions).toEqual([]);
  });

  it("still clears local session when backend logout fails", async () => {
    getTokenMock.mockReturnValue({
      accessToken: "acc-1",
      refreshToken: "ref-1",
      expires: Date.now() + 60_000
    });
    logoutApiMock.mockRejectedValue(new Error("network down"));

    const userStore = useUserStore();
    await userStore.logOut();

    expect(logoutApiMock).toHaveBeenCalledTimes(1);
    expect(removeTokenMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/login");
  });

  it("skips backend logout when remote is false (expired refresh fallback)", async () => {
    getTokenMock.mockReturnValue({
      accessToken: "expired",
      refreshToken: "ref-1",
      expires: 0
    });

    const userStore = useUserStore();
    await userStore.logOut({ remote: false });

    expect(logoutApiMock).not.toHaveBeenCalled();
    expect(removeTokenMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/login");
  });
});

describe("login challenge and restricted session", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
  });

  it("keeps a TOTP challenge out of token storage", async () => {
    loginMock.mockResolvedValue({
      code: 0,
      data: {
        totpRequired: true,
        challengeId: "a".repeat(32),
        passwordChangeRequired: true
      }
    });
    const user = useUserStore();
    expect(
      (await user.loginByUsername({ username: "admin" })).data.challengeId
    ).toBe("a".repeat(32));
    expect(setTokenMock).not.toHaveBeenCalled();
    expect(user.accountStateLoaded).toBe(false);
  });

  it("stores only completed verification and drops restricted business grants", async () => {
    verifyMock.mockResolvedValue({
      code: 0,
      data: {
        accessToken: "access",
        refreshToken: "refresh",
        passwordChangeRequired: true,
        roles: ["admin"],
        permissions: ["*"],
        expires: ""
      }
    });
    const user = useUserStore();
    await user.verifyTotpChallenge({
      challengeId: "a".repeat(32),
      code: "123456"
    });
    expect(setTokenMock).toHaveBeenCalledWith(
      expect.objectContaining({
        accessToken: "access",
        roles: [],
        permissions: [],
        passwordChangeRequired: true
      })
    );
    expect(user.passwordChangeRequired).toBe(true);
    expect(user.accountStateLoaded).toBe(true);
  });

  it("rejects failed verification and an incomplete token pair", async () => {
    const user = useUserStore();
    verifyMock.mockResolvedValue({ code: 10137, message: "验证码无效" });
    await expect(
      user.verifyTotpChallenge({ challengeId: "a".repeat(32), code: "000000" })
    ).rejects.toThrow("验证码无效");
    loginMock.mockResolvedValue({
      code: 0,
      data: { accessToken: "access", refreshToken: "" }
    });
    await expect(user.loginByUsername({})).rejects.toThrow("登录令牌缺失");
    expect(setTokenMock).not.toHaveBeenCalled();
  });

  it("reloads current server lifecycle state once before business routing", async () => {
    profileMock.mockResolvedValue({
      code: 0,
      data: { passwordChangeRequired: true }
    });
    const user = useUserStore();
    await user.loadAccountState();
    await user.loadAccountState();
    expect(profileMock).toHaveBeenCalledTimes(1);
    expect(user.passwordChangeRequired).toBe(true);
  });

  it("rejects malformed challenge ids without writing tokens", async () => {
    loginMock.mockResolvedValue({
      code: 0,
      data: { totpRequired: true, challengeId: "not-a-valid-challenge" }
    });
    const user = useUserStore();
    await expect(user.loginByUsername({})).rejects.toThrow("验证挑战无效");
    expect(setTokenMock).not.toHaveBeenCalled();
    expect(user.accountStateLoaded).toBe(false);
  });

  it("preserves the backend business error code on failed TOTP verification", async () => {
    verifyMock.mockResolvedValue({
      code: 10138,
      message: "验证挑战无效或已过期"
    });
    const user = useUserStore();
    await expect(
      user.verifyTotpChallenge({ challengeId: "b".repeat(32), code: "123456" })
    ).rejects.toMatchObject({
      name: "EnvelopeError",
      code: 10138,
      message: "验证挑战无效或已过期"
    });
    expect(setTokenMock).not.toHaveBeenCalled();
  });

  it("fails closed when server lifecycle state cannot be loaded and resets on logout", async () => {
    profileMock.mockResolvedValueOnce({
      code: 500,
      message: "服务不可用"
    });
    const user = useUserStore();
    await expect(user.loadAccountState()).rejects.toThrow("服务不可用");
    expect(user.accountStateLoaded).toBe(false);

    profileMock.mockResolvedValueOnce({
      code: 0,
      data: { passwordChangeRequired: true }
    });
    await user.loadAccountState();
    expect(user.passwordChangeRequired).toBe(true);
    await user.logOut({ remote: false });
    expect(user.passwordChangeRequired).toBe(false);
    expect(user.accountStateLoaded).toBe(false);
  });
});
