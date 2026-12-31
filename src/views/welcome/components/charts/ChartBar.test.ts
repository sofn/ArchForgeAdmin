import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { ref } from "vue";

const { setOptions } = vi.hoisted(() => ({ setOptions: vi.fn() }));
vi.mock("@pureadmin/utils", () => ({
  useDark: () => ({ isDark: ref(false) }),
  useECharts: () => ({ setOptions })
}));

import ChartBar from "./ChartBar.vue";

describe("dashboard trend chart", () => {
  beforeEach(() => vi.clearAllMocks());

  it("labels dates and series from the real trend response", async () => {
    const wrapper = mount(ChartBar, {
      props: {
        dates: ["2026-12-30", "2026-12-31"],
        userData: [4, 1],
        articleData: [2, 3]
      }
    });
    await flushPromises();
    expect(setOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({
        legend: expect.objectContaining({ data: ["用户", "文章"] }),
        xAxis: [
          expect.objectContaining({ data: ["2026-12-30", "2026-12-31"] })
        ],
        series: [
          expect.objectContaining({ name: "用户", data: [4, 1] }),
          expect.objectContaining({ name: "文章", data: [2, 3] })
        ]
      })
    );

    await wrapper.setProps({
      dates: ["2027-01-01"],
      userData: [8],
      articleData: [5]
    });
    await flushPromises();
    expect(setOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({
        xAxis: [expect.objectContaining({ data: ["2027-01-01"] })],
        series: [
          expect.objectContaining({ name: "用户", data: [8] }),
          expect.objectContaining({ name: "文章", data: [5] })
        ]
      })
    );
  });

  it("shows an empty axis for an empty response", async () => {
    mount(ChartBar);
    await flushPromises();
    expect(setOptions).toHaveBeenLastCalledWith(
      expect.objectContaining({
        xAxis: [expect.objectContaining({ data: [] })]
      })
    );
  });
});
