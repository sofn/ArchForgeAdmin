import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const {
  logoutApiMock,
  getTokenMock,
  removeTokenMock,
  resetRouterMock,
  pushMock,
  handleTagsMock,
  storageRemoveMock
} = vi.hoisted(() => ({
  logoutApiMock: vi.fn(),
  getTokenMock: vi.fn(),
  removeTokenMock: vi.fn(),
  resetRouterMock: vi.fn(),
  pushMock: vi.fn(),
  handleTagsMock: vi.fn(),
  storageRemoveMock: vi.fn()
}));

vi.mock("@/api/user", () => ({
  getLogin: vi.fn(),
  refreshTokenApi: vi.fn(),
  logoutApi: logoutApiMock
}));
vi.mock("@/utils/auth", () => ({
  userKey: "user-info",
  getStoredUserInfo: () => null,
  getToken: getTokenMock,
  setToken: vi.fn(),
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
