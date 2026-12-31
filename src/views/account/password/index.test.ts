import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createRequire } from "node:module";
import type { Plugin } from "vue";

// Node's native ESM import of async-validator differs from Vite; use the real CommonJS build.
const ElementPlus = createRequire(import.meta.url)("element-plus")
  .default as Plugin;

const {
  changeMyPassword,
  getLoginConfig,
  encryptPassword,
  logOut,
  message,
  userState
} = vi.hoisted(() => ({
  changeMyPassword: vi.fn(),
  getLoginConfig: vi.fn(),
  encryptPassword: vi.fn(),
  logOut: vi.fn(),
  message: vi.fn(),
  userState: { passwordChangeRequired: false }
}));
vi.mock("@/api/profile", () => ({ changeMyPassword }));
vi.mock("@/api/user", () => ({ getLoginConfig }));
vi.mock("@/utils/passwordCipher", () => ({ encryptPassword }));
vi.mock("@/store/modules/user", () => ({
  useUserStoreHook: () => ({
    logOut,
    get passwordChangeRequired() {
      return userState.passwordChangeRequired;
    }
  })
}));
vi.mock("@/utils/message", () => ({ message }));

import Password from "./index.vue";

enableAutoUnmount(afterEach);

async function setup(newPassword = "NewPassword1", confirmation = newPassword) {
  const wrapper = mount(Password, { global: { plugins: [ElementPlus] } });
  await flushPromises();
  const inputs = wrapper.findAll("input");
  await inputs[0].setValue("CurrentPassword1");
  await inputs[1].setValue(newPassword);
  await inputs[2].setValue(confirmation);
  return wrapper;
}

describe("change my password", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getLoginConfig.mockResolvedValue({ code: 0, data: {} });
    changeMyPassword.mockResolvedValue({ code: 0, data: true });
    encryptPassword.mockImplementation(async value => `encrypted:${value}`);
    logOut.mockResolvedValue(undefined);
    userState.passwordChangeRequired = false;
  });

  it("shows a forced-change hint in restricted sessions and clears the session on success", async () => {
    userState.passwordChangeRequired = true;
    const wrapper = await setup();
    expect(
      wrapper.get('[data-test="password-change-required-hint"]').text()
    ).toContain("须先修改密码");

    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(changeMyPassword).toHaveBeenCalledTimes(1);
    expect(logOut).toHaveBeenCalledExactlyOnceWith({ remote: false });
  });

  it("encrypts all three fields and clears the local session after success", async () => {
    const wrapper = await setup();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(encryptPassword.mock.calls).toEqual([
      ["CurrentPassword1", null],
      ["NewPassword1", null],
      ["NewPassword1", null]
    ]);
    expect(changeMyPassword).toHaveBeenCalledWith({
      oldPassword: "encrypted:CurrentPassword1",
      newPassword: "encrypted:NewPassword1",
      confirmPassword: "encrypted:NewPassword1"
    });
    expect(logOut).toHaveBeenCalledExactlyOnceWith({ remote: false });
    expect(message).toHaveBeenCalledWith("密码已修改，请重新登录", {
      type: "success"
    });
    expect(wrapper.findAll("input").map(input => input.element.value)).toEqual([
      "",
      "",
      ""
    ]);
  });

  it.each([
    ["weak", "weak", "新密码须为"],
    ["NewPassword1", "DifferentPassword1", "两次输入的新密码不一致"],
    [`Aa1${"中".repeat(24)}`, `Aa1${"中".repeat(24)}`, "不超过72字节"]
  ])(
    "rejects invalid password input before sending it",
    async (value, confirmation, error) => {
      const wrapper = await setup(value, confirmation);
      await wrapper.get("form").trigger("submit");
      await flushPromises();
      await vi.waitFor(() => expect(wrapper.text()).toContain(error));
      expect(encryptPassword).not.toHaveBeenCalled();
      expect(changeMyPassword).not.toHaveBeenCalled();
      expect(logOut).not.toHaveBeenCalled();
    }
  );

  it.each([
    [{ code: 123, message: "当前密码不正确" }, "当前密码不正确"],
    [{ code: 0, data: false }, "密码修改未完成，请重试"]
  ])(
    "keeps the session and form when the server does not confirm success",
    async (response, error) => {
      changeMyPassword.mockResolvedValue(response);
      const wrapper = await setup();
      await wrapper.get("form").trigger("submit");
      await flushPromises();
      expect(wrapper.get('[role="alert"]').text()).toContain(error);
      expect(wrapper.findAll("input")[0].element.value).toBe(
        "CurrentPassword1"
      );
      expect(logOut).not.toHaveBeenCalled();
      expect(message).not.toHaveBeenCalled();
    }
  );

  it("blocks submission after a config failure and allows a retry", async () => {
    getLoginConfig.mockRejectedValueOnce(new Error("配置加载失败"));
    const wrapper = await setup();
    expect(wrapper.get('[role="alert"]').text()).toContain("配置加载失败");
    expect(
      wrapper.get('button[type="submit"]').attributes("disabled")
    ).toBeDefined();
    await wrapper.get("form").trigger("submit");
    expect(changeMyPassword).not.toHaveBeenCalled();
    await wrapper.get('[role="alert"] button').trigger("click");
    await flushPromises();
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(
      wrapper.get('button[type="submit"]').attributes("disabled")
    ).toBeUndefined();
  });

  it("does not send plaintext after encryption fails", async () => {
    encryptPassword.mockRejectedValue(new Error("加密失败"));
    const wrapper = await setup();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain("加密失败");
    expect(changeMyPassword).not.toHaveBeenCalled();
    expect(logOut).not.toHaveBeenCalled();
  });

  it("sends only one request while a password change is pending", async () => {
    let resolveRequest: (value: { code: number; data: boolean }) => void;
    changeMyPassword.mockReturnValue(
      new Promise(resolve => {
        resolveRequest = resolve;
      })
    );
    const wrapper = await setup();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    await wrapper.get("form").trigger("submit");
    await flushPromises();
    expect(changeMyPassword).toHaveBeenCalledTimes(1);
    resolveRequest!({ code: 0, data: true });
    await flushPromises();
    expect(logOut).toHaveBeenCalledTimes(1);
  });
});
