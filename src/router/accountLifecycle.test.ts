import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Cookies from "js-cookie";

vi.stubEnv("VITE_ROUTER_HISTORY", "hash");

const { loginMock, logoutApiMock, profileMock, asyncRoutesMock } = vi.hoisted(
  () => ({
    loginMock: vi.fn(),
    logoutApiMock: vi.fn(),
    profileMock: vi.fn(),
    asyncRoutesMock: vi.fn()
  })
);

vi.mock("@/api/user", () => ({
  getLogin: loginMock,
  verifyTotpLogin: vi.fn(),
  refreshTokenApi: vi.fn(),
  logoutApi: logoutApiMock
}));
vi.mock("@/api/profile", () => ({ getMyProfile: profileMock }));
vi.mock("@/plugins/i18n", () => ({
  $t: (key: string) => key,
  transformI18n: (key: unknown) => key,
  useI18n: () => ({ t: (key: string) => key }),
  i18n: { global: { locale: "zh" } }
}));
vi.mock("@/api/routes", () => ({ getAsyncRoutes: asyncRoutesMock }));

vi.mock("@/layout/index.vue", () => ({
  default: { name: "LayoutStub", template: "<div />" }
}));
vi.mock("@/views/welcome/index.vue", () => ({
  default: { name: "WelcomeStub", template: "<div />" }
}));
vi.mock("@/views/account/password/index.vue", () => ({
  default: { name: "AccountPasswordStub", template: "<div />" }
}));
vi.mock("@/views/account/profile/index.vue", () => ({
  default: { name: "AccountProfileStub", template: "<div />" }
}));
vi.mock("@/views/login/index.vue", () => ({
  default: { name: "LoginStub", template: "<div />" }
}));

const { router, resetRouter } = await import("./index");
const { useUserStoreHook } = await import("@/store/modules/user");
const { usePermissionStoreHook } = await import("@/store/modules/permission");
const { getToken, TokenKey, multipleTabsKey } = await import("@/utils/auth");

function seedSession(passwordChangeRequired: boolean) {
  Cookies.set(
    TokenKey,
    JSON.stringify({
      accessToken: "seed-access",
      refreshToken: "seed-refresh",
      expires: Date.now() + 3600_000,
      passwordChangeRequired
    })
  );
  Cookies.set(multipleTabsKey, "true");
  sessionStorage.setItem(
    "user-info",
    JSON.stringify({
      accessToken: "seed-access",
      refreshToken: "seed-refresh",
      expires: Date.now() + 3600_000,
      username: "seed-user",
      nickname: "Seed",
      avatar: "",
      roles: ["admin"],
      permissions: ["*"],
      passwordChangeRequired
    })
  );
}

describe("account lifecycle router guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Cookies.remove(TokenKey);
    Cookies.remove(multipleTabsKey);
    localStorage.clear();
    sessionStorage.clear();
    // happy-dom 空 Storage 会被 @pureadmin/utils 的 isEmpty 误判而跳过 setItem
    localStorage.setItem("__probe", "1");
    sessionStorage.setItem("__probe", "1");
    resetRouter();
    const userStore = useUserStoreHook();
    userStore.$reset();
    userStore.accountStateLoaded = false;
    userStore.passwordChangeRequired = false;
    usePermissionStoreHook().$reset();
    asyncRoutesMock.mockResolvedValue({
      code: 0,
      data: [
        {
          path: "/biz-menu",
          name: "BizMenu",
          component: () => import("@/views/welcome/index.vue"),
          meta: { title: "业务菜单", roles: ["admin"] }
        }
      ]
    });
    logoutApiMock.mockResolvedValue({ code: 0, data: true });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("reloads normal session state and initializes business menus/routes once", async () => {
    seedSession(false);
    profileMock.mockResolvedValue({
      code: 0,
      data: { passwordChangeRequired: false }
    });

    await router.push("/welcome");
    expect(profileMock).toHaveBeenCalledTimes(1);
    expect(router.currentRoute.value.path).toBe("/welcome");
    expect(asyncRoutesMock).toHaveBeenCalledTimes(1);
    expect(router.hasRoute("BizMenu")).toBe(true);
  });

  it("sends a restricted login to /account/password without business routes or menu grants", async () => {
    loginMock.mockResolvedValue({
      code: 0,
      data: {
        accessToken: "restricted-at",
        refreshToken: "restricted-rt",
        expires: "2099/01/01 00:00:00",
        username: "admin",
        nickname: "Admin",
        avatar: "",
        roles: ["admin"],
        permissions: ["*"],
        passwordChangeRequired: true,
        totpRequired: false,
        challengeId: ""
      }
    });
    const userStore = useUserStoreHook();
    await userStore.loginByUsername({ username: "admin" });
    expect(userStore.roles).toEqual([]);
    expect(userStore.permissions).toEqual([]);

    await router.push("/");
    expect(router.currentRoute.value.path).toBe("/account/password");
    expect(asyncRoutesMock).not.toHaveBeenCalled();
    expect(usePermissionStoreHook().wholeMenus).toEqual([]);

    await router.push("/account/profile");
    expect(router.currentRoute.value.path).toBe("/account/password");
    await router.push("/welcome");
    expect(router.currentRoute.value.path).toBe("/account/password");
    await router.push("/account/password");
    expect(router.currentRoute.value.path).toBe("/account/password");
    expect(asyncRoutesMock).not.toHaveBeenCalled();
  });

  it("reloads restricted state from the server before routing even if cached flag was false", async () => {
    seedSession(false);
    profileMock.mockResolvedValue({
      code: 0,
      data: { passwordChangeRequired: true }
    });
    const userStore = useUserStoreHook();
    userStore.passwordChangeRequired = false;
    userStore.accountStateLoaded = false;

    await router.push("/welcome");
    expect(profileMock).toHaveBeenCalledTimes(1);
    expect(router.currentRoute.value.path).toBe("/account/password");
    expect(asyncRoutesMock).not.toHaveBeenCalled();
    expect(userStore.passwordChangeRequired).toBe(true);
  });

  it("clears the session and returns to login when reload account-state check fails", async () => {
    seedSession(false);
    profileMock.mockRejectedValue(new Error("网络不可达"));

    await router.push("/welcome");
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe("/login");
    });
    expect(getToken()).toBeNull();
    expect(sessionStorage.getItem("user-info")).toBeNull();
    expect(Cookies.get(multipleTabsKey)).toBeUndefined();
    expect(asyncRoutesMock).not.toHaveBeenCalled();

    profileMock.mockResolvedValue({ code: 401, message: "未登录" });
    seedSession(true);
    const userStore = useUserStoreHook();
    userStore.accountStateLoaded = false;
    await router.push("/account/password");
    await vi.waitFor(() => {
      expect(router.currentRoute.value.path).toBe("/login");
    });
    expect(getToken()).toBeNull();
    expect(asyncRoutesMock).not.toHaveBeenCalled();
  });

  it("allows a normal in-app session to open the password and security pages without re-init", async () => {
    seedSession(false);
    profileMock.mockResolvedValue({
      code: 0,
      data: { passwordChangeRequired: false }
    });
    const userStore = useUserStoreHook();
    userStore.accountStateLoaded = true;
    userStore.passwordChangeRequired = false;

    await router.push("/account/password");
    expect(router.currentRoute.value.path).toBe("/account/password");
    expect(asyncRoutesMock).not.toHaveBeenCalled();
  });

  it("keeps a pending TOTP challenge out of credentials so protected routes go to login", async () => {
    loginMock.mockResolvedValue({
      code: 0,
      data: {
        totpRequired: true,
        challengeId: "c".repeat(32),
        passwordChangeRequired: false,
        roles: [],
        permissions: []
      }
    });
    const userStore = useUserStoreHook();
    await userStore.loginByUsername({ username: "admin" });
    expect(userStore.accountStateLoaded).toBe(false);
    expect(getToken()).toBeNull();
    expect(Cookies.get(multipleTabsKey)).toBeUndefined();

    await router.push("/welcome");
    expect(router.currentRoute.value.path).toBe("/login");
    expect(asyncRoutesMock).not.toHaveBeenCalled();
  });
});
