import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import Cookies from "js-cookie";
import { createRequire } from "node:module";
import type { Plugin } from "vue";

vi.stubEnv("VITE_ROUTER_HISTORY", "hash");

const ElementPlus = createRequire(import.meta.url)("element-plus")
  .default as Plugin;

const {
  getLoginMock,
  verifyTotpMock,
  getLoginConfigMock,
  getCaptchaMock,
  initRouterMock,
  getTopMenuMock,
  pushMock,
  messageMock
} = vi.hoisted(() => ({
  getLoginMock: vi.fn(),
  verifyTotpMock: vi.fn(),
  getLoginConfigMock: vi.fn(),
  getCaptchaMock: vi.fn(),
  initRouterMock: vi.fn(),
  getTopMenuMock: vi.fn(),
  pushMock: vi.fn(),
  messageMock: vi.fn()
}));

vi.mock("@/api/user", () => ({
  getLogin: getLoginMock,
  verifyTotpLogin: verifyTotpMock,
  getLoginConfig: getLoginConfigMock,
  getCaptcha: getCaptchaMock
}));
vi.mock("vue-router", async importOriginal => ({
  ...(await importOriginal<typeof import("vue-router")>()),
  useRouter: () => ({ push: pushMock })
}));
vi.mock("@/router/utils", async importOriginal => ({
  ...(await importOriginal<typeof import("@/router/utils")>()),
  initRouter: initRouterMock,
  getTopMenu: getTopMenuMock
}));
vi.mock("@/utils/message", () => ({ message: messageMock }));
vi.mock("@/utils/passwordCipher", () => ({
  encryptPassword: vi.fn(async (password: string) => `encrypted:${password}`)
}));
vi.mock("vue-i18n", () => ({
  useI18n: () => ({ t: (key: string) => key })
}));
vi.mock("@/plugins/i18n", () => ({
  $t: (key: string) => key,
  transformI18n: (key: unknown) => key,
  useI18n: () => ({ t: (key: string) => key }),
  i18n: { global: { locale: "zh" } }
}));
vi.mock("./utils/static", () => ({
  bg: "bg.png",
  avatar: { template: "<i />" },
  illustration: { template: "<i />" }
}));
vi.mock("./utils/motion", () => ({
  default: { name: "Motion", template: "<div><slot /></div>" }
}));
vi.mock("@/components/ReTypeit", () => ({
  default: { name: "TypeIt", template: "<span />" }
}));
vi.mock("@/layout/hooks/useLayout", () => ({
  useLayout: () => ({ initStorage: vi.fn() })
}));
vi.mock("@/layout/hooks/useDataThemeChange", async () => {
  const { ref } = await import("vue");
  return {
    useDataThemeChange: () => ({
      dataTheme: ref(false),
      themeMode: ref("light"),
      dataThemeChange: vi.fn()
    })
  };
});
vi.mock("@/layout/hooks/useNav", async () => {
  const { ref } = await import("vue");
  return { useNav: () => ({ title: ref("ArchForge") }) };
});

const { default: Login } = await import("./index.vue");
const { useUserStoreHook } = await import("@/store/modules/user");
const { getToken, TokenKey, multipleTabsKey } = await import("@/utils/auth");

function sessionPayload(overrides: Record<string, unknown> = {}) {
  return {
    accessToken: "access-1",
    refreshToken: "refresh-1",
    expires: "2099/01/01 00:00:00",
    avatar: "",
    username: "admin",
    nickname: "Admin",
    roles: ["admin"],
    permissions: ["*"],
    passwordChangeRequired: false,
    totpRequired: false,
    challengeId: "",
    ...overrides
  };
}

async function loginWithPassword(wrapper: ReturnType<typeof mount>) {
  const inputs = wrapper.findAll('input:not([type="checkbox"])');
  await inputs[0].setValue("admin");
  await inputs[1].setValue("Password1");
  await wrapper
    .get('button[type="button"].el-button--primary')
    .trigger("click");
  await flushPromises();
}

describe("login page TOTP challenge and password lifecycle", () => {
  enableAutoUnmount(afterEach);

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    // 避免 happy-dom 空 Storage 被 @pureadmin/utils isEmpty 跳过写入
    localStorage.setItem("__probe", "1");
    sessionStorage.setItem("__probe", "1");
    Cookies.remove(TokenKey);
    Cookies.remove(multipleTabsKey);
    const store = useUserStoreHook();
    store.$reset();
    store.passwordChangeRequired = false;
    store.accountStateLoaded = false;
    pushMock.mockResolvedValue(undefined);
    initRouterMock.mockResolvedValue(undefined);
    getTopMenuMock.mockReturnValue({ path: "/welcome" });
    getLoginConfigMock.mockResolvedValue({
      code: 0,
      data: { isCaptchaOn: false, rsaPublicKey: "test-public-key" }
    });
    getCaptchaMock.mockResolvedValue({ code: 0, data: { isCaptchaOn: false } });
  });

  it("normal login initializes business routes and goes to home", async () => {
    getLoginMock.mockResolvedValue({ code: 0, data: sessionPayload() });
    const wrapper = mount(Login, {
      global: {
        plugins: [ElementPlus],
        stubs: { IconifyIconOffline: true },
        directives: { tippy: {} }
      }
    });
    await flushPromises();

    await loginWithPassword(wrapper);

    expect(getLoginMock).toHaveBeenCalledTimes(1);
    expect(initRouterMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/welcome");
    expect(getToken()?.accessToken).toBe("access-1");
    expect(wrapper.find('[data-test="totp-challenge-form"]').exists()).toBe(
      false
    );
  });

  it("restricted login navigates to /account/password without initializing menus and stores no business grants", async () => {
    getLoginMock.mockResolvedValue({
      code: 0,
      data: sessionPayload({ passwordChangeRequired: true })
    });
    const wrapper = mount(Login, {
      global: {
        plugins: [ElementPlus],
        stubs: { IconifyIconOffline: true },
        directives: { tippy: {} }
      }
    });
    await flushPromises();

    await loginWithPassword(wrapper);

    expect(initRouterMock).not.toHaveBeenCalled();
    expect(pushMock).toHaveBeenCalledWith("/account/password");
    expect(getToken()?.passwordChangeRequired).toBe(true);
    const store = useUserStoreHook();
    expect(store.roles).toEqual([]);
    expect(store.permissions).toEqual([]);
    expect(store.passwordChangeRequired).toBe(true);
  });

  it("TOTP challenge stores no credentials, wrong code keeps challenge, valid code completes login", async () => {
    getLoginMock.mockResolvedValue({
      code: 0,
      data: sessionPayload({
        totpRequired: true,
        challengeId: "a".repeat(32),
        accessToken: "",
        refreshToken: ""
      })
    });
    const wrapper = mount(Login, {
      global: {
        plugins: [ElementPlus],
        stubs: { IconifyIconOffline: true },
        directives: { tippy: {} }
      }
    });
    await flushPromises();
    await loginWithPassword(wrapper);

    expect(wrapper.find('[data-test="totp-challenge-form"]').exists()).toBe(
      true
    );
    expect(getToken()).toBeNull();
    expect(Cookies.get(multipleTabsKey)).toBeUndefined();
    expect(sessionStorage.getItem("user-info")).toBeNull();
    expect(initRouterMock).not.toHaveBeenCalled();

    verifyTotpMock.mockResolvedValueOnce({
      code: 10137,
      message: "验证码无效或已使用"
    });
    const codeInput = wrapper.get('input[aria-label="动态验证码"]');
    await codeInput.setValue("123456");
    await wrapper.get('[data-test="totp-challenge-form"]').trigger("submit");
    await flushPromises();

    expect(verifyTotpMock).toHaveBeenLastCalledWith({
      challengeId: "a".repeat(32),
      code: "123456"
    });
    expect(wrapper.find('[data-test="totp-challenge-form"]').exists()).toBe(
      true
    );
    expect(wrapper.get('[role="alert"]').text()).toContain(
      "验证码无效或已使用"
    );
    expect(getToken()).toBeNull();
    expect(initRouterMock).not.toHaveBeenCalled();

    verifyTotpMock.mockResolvedValueOnce({
      code: 0,
      data: sessionPayload({
        accessToken: "final-access",
        refreshToken: "final-refresh"
      })
    });
    await codeInput.setValue("654321");
    await wrapper.get('[data-test="totp-challenge-form"]').trigger("submit");
    await flushPromises();

    expect(verifyTotpMock).toHaveBeenLastCalledWith({
      challengeId: "a".repeat(32),
      code: "654321"
    });
    expect(verifyTotpMock.mock.lastCall?.[0]).not.toHaveProperty(
      "recoveryCode"
    );
    expect(getToken()?.accessToken).toBe("final-access");
    expect(initRouterMock).toHaveBeenCalledTimes(1);
    expect(pushMock).toHaveBeenCalledWith("/welcome");
  });

  it("expired or exhausted challenge (10138) resets to password login without a token", async () => {
    getLoginMock.mockResolvedValue({
      code: 0,
      data: sessionPayload({
        totpRequired: true,
        challengeId: "b".repeat(32)
      })
    });
    const wrapper = mount(Login, {
      global: {
        plugins: [ElementPlus],
        stubs: { IconifyIconOffline: true },
        directives: { tippy: {} }
      }
    });
    await flushPromises();
    await loginWithPassword(wrapper);

    verifyTotpMock.mockResolvedValue({
      code: 10138,
      message: "验证挑战无效或已过期"
    });
    await wrapper.get('input[aria-label="动态验证码"]').setValue("123456");
    await wrapper.get('[data-test="totp-challenge-form"]').trigger("submit");
    await flushPromises();

    expect(wrapper.find('[data-test="totp-challenge-form"]').exists()).toBe(
      false
    );
    expect(getToken()).toBeNull();
    expect(initRouterMock).not.toHaveBeenCalled();
    expect(pushMock).not.toHaveBeenCalled();
  });

  it("verifies with a recovery code alone and honors passwordChangeRequired on completion", async () => {
    getLoginMock.mockResolvedValue({
      code: 0,
      data: sessionPayload({
        totpRequired: true,
        challengeId: "d".repeat(32)
      })
    });
    const wrapper = mount(Login, {
      global: {
        plugins: [ElementPlus],
        stubs: { IconifyIconOffline: true },
        directives: { tippy: {} }
      }
    });
    await flushPromises();
    await loginWithPassword(wrapper);

    await wrapper
      .get('input[type="radio"][value="recoveryCode"]')
      .setValue(true);
    await flushPromises();
    const recovery = "R".repeat(23) + "1";
    await wrapper.get('input[aria-label="恢复码"]').setValue(recovery);

    verifyTotpMock.mockResolvedValueOnce({
      code: 0,
      data: sessionPayload({
        accessToken: "mfa-restricted",
        passwordChangeRequired: true
      })
    });
    await wrapper.get('[data-test="totp-challenge-form"]').trigger("submit");
    await flushPromises();

    expect(verifyTotpMock).toHaveBeenLastCalledWith({
      challengeId: "d".repeat(32),
      recoveryCode: recovery
    });
    expect(verifyTotpMock.mock.lastCall?.[0]).not.toHaveProperty("code");
    expect(pushMock).toHaveBeenCalledWith("/account/password");
    expect(initRouterMock).not.toHaveBeenCalled();
    expect(getToken()?.passwordChangeRequired).toBe(true);
  });
});
