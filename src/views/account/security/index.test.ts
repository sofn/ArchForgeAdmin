import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { createRequire } from "node:module";
import type { Plugin } from "vue";

const ElementPlus = createRequire(import.meta.url)("element-plus")
  .default as Plugin;

const {
  statusMock,
  setupMock,
  confirmMock,
  disableMock,
  rotateMock,
  getLoginConfigMock,
  encryptPasswordMock,
  logOutMock,
  messageMock
} = vi.hoisted(() => ({
  statusMock: vi.fn(),
  setupMock: vi.fn(),
  confirmMock: vi.fn(),
  disableMock: vi.fn(),
  rotateMock: vi.fn(),
  getLoginConfigMock: vi.fn(),
  encryptPasswordMock: vi.fn(),
  logOutMock: vi.fn(),
  messageMock: vi.fn()
}));

vi.mock("@/api/profile", () => ({
  getTotpStatus: statusMock,
  setupTotp: setupMock,
  confirmTotp: confirmMock,
  disableTotp: disableMock,
  rotateTotpRecovery: rotateMock
}));
vi.mock("@/api/user", () => ({ getLoginConfig: getLoginConfigMock }));
vi.mock("@/utils/passwordCipher", () => ({
  encryptPassword: encryptPasswordMock
}));
vi.mock("@/store/modules/user", () => ({
  useUserStoreHook: () => ({ logOut: logOutMock })
}));
vi.mock("@/utils/message", () => ({ message: messageMock }));

import Security from "./index.vue";

enableAutoUnmount(afterEach);

const TEN_CODES = Array.from(
  { length: 10 },
  (_, i) => `${"k".repeat(22)}${String(i).padStart(2, "0")}`
);

const SETUP_DATA = {
  enrollmentId: "e".repeat(32),
  secret: "JBSWY3DPEHPK3PXP",
  otpauthUri:
    "otpauth://totp/ArchForge:admin?secret=JBSWY3DPEHPK3PXP&issuer=ArchForge",
  expiresIn: 300
};

async function mountReady(
  enabled = false,
  available = true
): Promise<ReturnType<typeof mount>> {
  statusMock.mockResolvedValue({
    code: 0,
    data: { available, enabled, recoveryCodeCount: enabled ? 7 : 0 }
  });
  const wrapper = mount(Security, { global: { plugins: [ElementPlus] } });
  await flushPromises();
  return wrapper;
}

function clickPanelButton(
  panel: ReturnType<ReturnType<typeof mount>["get"]>,
  label: string
) {
  const button = panel.findAll("button").find(b => b.text() === label);
  if (!button) throw new Error(`Button not found: ${label}`);
  return button.trigger("click");
}

describe("account security TOTP page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    getLoginConfigMock.mockResolvedValue({
      code: 0,
      data: { rsaPublicKey: "base64-public-key" }
    });
    encryptPasswordMock.mockImplementation(
      async (password: string) => `rsa-encrypted:${password}`
    );
    logOutMock.mockResolvedValue(undefined);
  });

  it("runs password re-auth + setup + confirm and shows 10 recovery codes once before local logout", async () => {
    setupMock.mockResolvedValue({ code: 0, data: SETUP_DATA });
    confirmMock.mockResolvedValueOnce({
      code: 10137,
      message: "验证码无效或已使用"
    });
    confirmMock.mockResolvedValueOnce({
      code: 0,
      data: { recoveryCodes: TEN_CODES }
    });

    const wrapper = await mountReady(false);
    const panel = wrapper.get('[data-test="setup-panel"]');
    await panel.get('input[type="password"]').setValue("Password1");
    await clickPanelButton(panel, "开始绑定");
    await flushPromises();

    expect(encryptPasswordMock).toHaveBeenCalledWith(
      "Password1",
      "base64-public-key"
    );
    expect(setupMock).toHaveBeenCalledWith({
      password: "rsa-encrypted:Password1"
    });
    expect(wrapper.get('[data-test="totp-secret"]').text()).toBe(
      SETUP_DATA.secret
    );
    expect(wrapper.get('[data-test="totp-otpauth"]').text()).toBe(
      SETUP_DATA.otpauthUri
    );

    // 第一次确认失败：保留 pending setup 供重试，不退出会话
    await panel.get('input[maxlength="6"]').setValue("111111");
    await clickPanelButton(panel, "确认绑定");
    await flushPromises();

    expect(panel.text()).toContain("验证码无效或已使用");
    expect(wrapper.get('[data-test="totp-secret"]').text()).toBe(
      SETUP_DATA.secret
    );
    expect(confirmMock).toHaveBeenLastCalledWith({
      enrollmentId: SETUP_DATA.enrollmentId,
      code: "111111"
    });
    expect(logOutMock).not.toHaveBeenCalled();

    // 第二次确认成功：显示一次性恢复码弹窗，必须明确勾选确认后才清理本地会话
    await panel.get('input[maxlength="6"]').setValue("222222");
    await clickPanelButton(panel, "确认绑定");
    await flushPromises();

    expect(confirmMock).toHaveBeenLastCalledWith({
      enrollmentId: SETUP_DATA.enrollmentId,
      code: "222222"
    });
    const dialog = wrapper.get('[data-test="recovery-codes"]');
    expect(dialog.findAll("li")).toHaveLength(10);
    for (const code of TEN_CODES) {
      expect(dialog.text()).toContain(code);
    }
    const confirmButton = wrapper.get('[data-test="recovery-confirm"]');
    expect(confirmButton.attributes("disabled")).toBeDefined();
    await confirmButton.trigger("click");
    expect(logOutMock).not.toHaveBeenCalled();

    await wrapper.get('.el-dialog input[type="checkbox"]').setValue(true);
    await wrapper.get('[data-test="recovery-confirm"]').trigger("click");
    await flushPromises();

    expect(logOutMock).toHaveBeenCalledExactlyOnceWith({ remote: false });
    expect(
      wrapper.get('[data-test="recovery-codes"]').findAll("li")
    ).toHaveLength(0);
    expect(wrapper.text()).not.toContain(TEN_CODES[0]);
  });

  it("keeps session and shows error when password re-authentication setup fails", async () => {
    setupMock.mockResolvedValue({
      code: 10139,
      message: "请重新验证当前密码"
    });
    const wrapper = await mountReady(false);
    const panel = wrapper.get('[data-test="setup-panel"]');
    await panel.get('input[type="password"]').setValue("WrongPassword1");
    await clickPanelButton(panel, "开始绑定");
    await flushPromises();

    expect(panel.text()).toContain("请重新验证当前密码");
    expect(wrapper.find('[data-test="totp-secret"]').exists()).toBe(false);
    expect(logOutMock).not.toHaveBeenCalled();
  });

  it("disables TOTP with code XOR recovery code and logs out locally only after server success", async () => {
    const wrapper = await mountReady(true);
    const panel = wrapper.get('[data-test="disable-panel"]');
    expect(panel.text()).toContain("7 个");

    disableMock.mockResolvedValueOnce({
      code: 10137,
      message: "验证码无效或已使用"
    });
    await panel.get('input[type="password"]').setValue("Password1");
    await panel.get('input[maxlength="6"]').setValue("123456");
    await clickPanelButton(panel, "解绑双重验证");
    await flushPromises();

    expect(disableMock).toHaveBeenLastCalledWith({
      password: "rsa-encrypted:Password1",
      code: "123456"
    });
    expect(disableMock.mock.lastCall?.[0]).not.toHaveProperty("recoveryCode");
    expect(panel.text()).toContain("验证码无效或已使用");
    expect(logOutMock).not.toHaveBeenCalled();

    await panel.get('input[type="radio"][value="recoveryCode"]').setValue(true);
    await flushPromises();
    const recovery = "a".repeat(23) + "9";
    await panel
      .get('input:not([type="password"]):not([type="radio"])')
      .setValue(recovery);

    disableMock.mockResolvedValueOnce({ code: 0, data: true });
    await clickPanelButton(panel, "解绑双重验证");
    await flushPromises();

    expect(disableMock).toHaveBeenLastCalledWith({
      password: "rsa-encrypted:Password1",
      recoveryCode: recovery
    });
    expect(logOutMock).toHaveBeenCalledExactlyOnceWith({ remote: false });
  });

  it("rotates recovery codes, shows new codes once, and logs out on explicit confirm", async () => {
    const rotated = TEN_CODES.map(c => `Z${c.slice(1)}`);
    rotateMock.mockResolvedValueOnce({
      code: 0,
      data: { recoveryCodes: rotated }
    });
    const wrapper = await mountReady(true);
    const panel = wrapper.get('[data-test="rotate-panel"]');
    await panel.get('input[type="password"]').setValue("Password1");
    await panel.get('input[maxlength="6"]').setValue("654321");
    await clickPanelButton(panel, "轮换恢复码");
    await flushPromises();

    expect(rotateMock).toHaveBeenCalledWith({
      password: "rsa-encrypted:Password1",
      code: "654321"
    });
    // 轮换接口本身已撤销服务端会话，但本地清理在用户确认保存恢复码时执行
    expect(logOutMock).not.toHaveBeenCalled();
    const dialog = wrapper.get('[data-test="recovery-codes"]');
    expect(dialog.findAll("li")).toHaveLength(10);
    for (const code of rotated) {
      expect(dialog.text()).toContain(code);
    }

    await wrapper.get('.el-dialog input[type="checkbox"]').setValue(true);
    await wrapper.get('[data-test="recovery-confirm"]').trigger("click");
    await flushPromises();
    expect(logOutMock).toHaveBeenCalledExactlyOnceWith({ remote: false });
    expect(wrapper.text()).not.toContain(rotated[0]);
  });

  it("hides management actions and informs user when TOTP feature is unavailable", async () => {
    const wrapper = await mountReady(false, false);
    expect(wrapper.text()).toContain("当前系统未开启双重验证功能");
    expect(wrapper.find('[data-test="setup-panel"]').exists()).toBe(false);
    expect(wrapper.find('[data-test="disable-panel"]').exists()).toBe(false);
  });
});
