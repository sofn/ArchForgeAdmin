import { describe, expect, it, vi, beforeEach } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";

const {
  hasPermsMock,
  getMetricsMock,
  getTrendsMock,
  getActivitiesMock,
  getTodoMock
} = vi.hoisted(() => ({
  hasPermsMock: vi.fn(),
  getMetricsMock: vi.fn(),
  getTrendsMock: vi.fn(),
  getActivitiesMock: vi.fn(),
  getTodoMock: vi.fn()
}));

vi.mock("@/utils/auth", () => ({
  hasPerms: hasPermsMock
}));
vi.mock("@/components/ReCol", () => ({
  default: { template: "<div><slot /></div>" }
}));
vi.mock("@/components/ReCountTo", () => ({
  ReNormalCountTo: { template: "<span />" }
}));
vi.mock("./components/charts", () => ({
  ChartBar: {
    name: "ChartBar",
    props: ["dates", "userData", "articleData"],
    template: "<div />"
  },
  ChartLine: { template: "<div />" }
}));
vi.mock("~icons/ri/group-line", () => ({ default: {} }));
vi.mock("~icons/ri/question-answer-line", () => ({ default: {} }));
vi.mock("~icons/ri/chat-check-line", () => ({ default: {} }));
vi.mock("~icons/ri/star-smile-line", () => ({ default: {} }));
vi.mock("./utils", () => ({
  useDark: () => ({ isDark: false })
}));
vi.mock("@/api/dashboard", () => ({
  getDashboardMetrics: getMetricsMock,
  getDashboardTrends: getTrendsMock,
  getDashboardActivities: getActivitiesMock,
  getDashboardTodo: getTodoMock
}));

import Welcome from "./index.vue";

describe("Welcome dashboard permission guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getMetricsMock.mockResolvedValue({
      code: 0,
      data: { userCount: 5, articleCount: 2, metaTableCount: 1, taskCount: 3 }
    });
    getTrendsMock.mockResolvedValue({ code: 0, data: [] });
    getActivitiesMock.mockResolvedValue({ code: 0, data: [] });
    getTodoMock.mockResolvedValue({ code: 0, data: [] });
  });

  const mountWelcome = () =>
    mount(Welcome, {
      global: {
        directives: {
          motion: {}
        },
        stubs: {
          "el-card": { template: "<div><slot /></div>" },
          "el-empty": {
            props: ["description"],
            template: "<div data-test='empty'>{{ description }}</div>"
          },
          "el-row": { template: "<div><slot /></div>" },
          "el-scrollbar": { template: "<div><slot /></div>" },
          "el-table": { template: "<div><slot /></div>" },
          "el-table-column": true,
          "el-tag": true,
          "el-timeline": { template: "<div><slot /></div>" },
          "el-timeline-item": { template: "<div><slot /></div>" },
          ReCol: { template: "<div><slot /></div>" },
          ReNormalCountTo: true,
          ChartBar: true,
          ChartLine: true,
          IconifyIconOffline: true
        }
      }
    });

  it("skips all dashboard requests and shows fallback when lacking dashboard:view", async () => {
    hasPermsMock.mockReturnValue(false);

    const wrapper = mountWelcome();
    await flushPromises();

    expect(getMetricsMock).not.toHaveBeenCalled();
    expect(getTrendsMock).not.toHaveBeenCalled();
    expect(getActivitiesMock).not.toHaveBeenCalled();
    expect(getTodoMock).not.toHaveBeenCalled();
    expect(wrapper.find("[data-test='empty']").exists()).toBe(true);
  });

  it("loads dashboard data when holding dashboard:view", async () => {
    hasPermsMock.mockImplementation(perm => perm === "dashboard:view");
    getTrendsMock.mockResolvedValue({
      code: 0,
      data: [
        { date: "2026-12-30", users: 4, articles: 2 },
        { date: "2026-12-31", users: 1, articles: 3 }
      ]
    });

    const wrapper = mountWelcome();
    await flushPromises();

    expect(getMetricsMock).toHaveBeenCalledTimes(1);
    expect(getTrendsMock).toHaveBeenCalledWith(7);
    expect(getActivitiesMock).toHaveBeenCalledTimes(1);
    expect(getTodoMock).toHaveBeenCalledTimes(1);
    expect(wrapper.find("[data-test='empty']").exists()).toBe(false);
    const bar = wrapper.findComponent({ name: "ChartBar" });
    expect(bar.props("dates")).toEqual(["2026-12-30", "2026-12-31"]);
    expect(bar.props("userData")).toEqual([4, 1]);
    expect(bar.props("articleData")).toEqual([2, 3]);
  });
});
