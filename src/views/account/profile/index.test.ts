import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import ElementPlus from "element-plus";

const { getMyProfile } = vi.hoisted(() => ({ getMyProfile: vi.fn() }));
vi.mock("@/api/profile", () => ({ getMyProfile }));

import Profile from "./index.vue";

describe("my read-only profile", () => {
  beforeEach(() => vi.clearAllMocks());

  it("loads the current account without requesting another user id", async () => {
    getMyProfile.mockResolvedValue({
      code: 0,
      data: {
        userInfo: {
          username: "reader",
          nickname: "查看人员",
          deptName: "研发",
          roleName: "访客",
          email: "reader@example.test",
          phoneNumber: "12345678900",
          avatar: ""
        }
      }
    });
    const wrapper = mount(Profile, { global: { plugins: [ElementPlus] } });
    await flushPromises();
    expect(getMyProfile).toHaveBeenCalledWith();
    expect(wrapper.text()).toContain("reader");
    expect(wrapper.text()).toContain("研发");
    expect(wrapper.text()).toContain("访客");
    expect(wrapper.find("input").exists()).toBe(false);
    expect(wrapper.find("button").exists()).toBe(false);
  });

  it("reports a business failure and allows a retry", async () => {
    getMyProfile.mockResolvedValueOnce({ code: 123, message: "账号暂不可用" });
    getMyProfile.mockResolvedValueOnce({
      code: 0,
      data: { userInfo: { username: "reader", avatar: "" } }
    });
    const wrapper = mount(Profile, { global: { plugins: [ElementPlus] } });
    await flushPromises();
    expect(wrapper.get('[role="alert"]').text()).toContain("账号暂不可用");
    await wrapper.get("button").trigger("click");
    await flushPromises();
    expect(getMyProfile).toHaveBeenCalledTimes(2);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(wrapper.text()).toContain("reader");
  });
});
