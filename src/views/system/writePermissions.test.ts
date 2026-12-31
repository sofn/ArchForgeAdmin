import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import type { Component } from "vue";

const { permissions, openDialog, handleReset } = vi.hoisted(() => ({
  permissions: new Set<string>(),
  openDialog: vi.fn(),
  handleReset: vi.fn()
}));

vi.mock("@/utils/auth", () => ({
  hasPerms: (value: string | string[]) =>
    permissions.has("*") ||
    (Array.isArray(value) ? value : [value]).every(p => permissions.has(p))
}));
vi.mock("@pureadmin/utils", () => ({
  deviceDetection: () => false,
  useResizeObserver: vi.fn(),
  delay: () => Promise.resolve(),
  subBefore: (value: string) => value
}));
vi.mock("@/components/ReIcon/src/hooks", () => ({
  useRenderIcon: () => undefined
}));
vi.mock("./user/tree.vue", () => ({
  default: { template: "<div />" }
}));
vi.mock("./user/utils/hook", () => ({ useUser: () => pageState() }));
vi.mock("./role/utils/hook", () => ({ useRole: () => pageState() }));
vi.mock("./menu/utils/hook", () => ({ useMenu: () => pageState() }));
vi.mock("./config/utils/hook", () => ({ useConfig: () => pageState() }));
vi.mock("./notice/utils/hook", () => ({ useNotice: () => pageState() }));
vi.mock("./dept/utils/hook", () => ({ useDept: () => pageState() }));
vi.mock("../cms/category/utils/hook", () => ({
  useCategory: () => pageState()
}));
vi.mock("@/api/dict", () => ({
  getDictTypePage: vi.fn(async () => ({
    code: 0,
    data: { list: [], total: 0, pageSize: 10, currentPage: 1 }
  })),
  getDictTypeByCode: vi.fn(),
  createDictType: vi.fn(),
  updateDictType: vi.fn(),
  deleteDictType: vi.fn(),
  createDictItem: vi.fn(),
  updateDictItem: vi.fn(),
  deleteDictItem: vi.fn()
}));
vi.mock("@/utils/message", () => ({ message: vi.fn() }));
vi.mock("@/plugins/i18n", () => ({ transformI18n: (value: string) => value }));
vi.mock("@/components/RePureTableBar", () => ({
  PureTableBar: {
    template:
      '<div><slot name="buttons" /><slot :size="\'default\'" :dynamicColumns="[]" /></div>'
  }
}));

import User from "./user/index.vue";
import Role from "./role/index.vue";
import Menu from "./menu/index.vue";
import Config from "./config/index.vue";
import Notice from "./notice/index.vue";
import Dept from "./dept/index.vue";
import Dict from "./dict/index.vue";
import Category from "../cms/category/index.vue";
import { perms } from "@/directives/perms";

function pageState() {
  return {
    form: {},
    columns: [],
    dataList: [],
    pagination: {},
    selectedNum: 1,
    deviceDetection: () => false,
    openDialog,
    handleReset,
    dataScopeForm: {},
    deptOptions: [],
    treeProps: {},
    isShow: false,
    dataScopeShow: false
  };
}

const slotStub = { template: "<div><slot /></div>" };

function mountPage(page: Component) {
  return mount(page, {
    global: {
      directives: { perms, motionFade: {}, tippy: {} },
      stubs: {
        "pure-table": {
          methods: {
            getTableRef: () => ({}),
            setAdaptive: () => undefined
          },
          template:
            "<div><slot name=\"operation\" :row=\"{ id: 7, name: 'test', username: 'test' }\" /></div>"
        },
        "el-form": slotStub,
        "el-form-item": slotStub,
        "el-input": true,
        "el-select": true,
        "el-option": true,
        "el-button": { template: "<button><slot /></button>" },
        "el-popconfirm": {
          template: '<div><slot name="reference" /></div>'
        },
        "el-dropdown": {
          template:
            '<div data-test="dropdown"><slot /><slot name="dropdown" /></div>'
        },
        "el-dropdown-menu": slotStub,
        "el-dropdown-item": slotStub,
        "el-dialog": true,
        "el-tree-v2": true,
        "el-checkbox": true,
        IconifyIconOffline: true
      }
    }
  });
}

describe("system write permissions", () => {
  beforeEach(() => {
    permissions.clear();
    vi.clearAllMocks();
  });

  it.each([
    ["user", User],
    ["role", Role],
    ["menu", Menu],
    ["config", Config],
    ["notice", Notice],
    ["dept", Dept],
    ["dict", Dict],
    ["category", Category]
  ] as const)(
    "keeps %s search available without write controls",
    async (_name, page) => {
      const wrapper = mountPage(page);
      await flushPromises();
      expect(wrapper.text()).toContain("搜索");
      for (const label of [
        "新增",
        "修改",
        "删除",
        "重置密码",
        "分配角色",
        "数据权限"
      ]) {
        expect(wrapper.text()).not.toContain(label);
      }
      expect(wrapper.find('[data-test="dropdown"]').exists()).toBe(false);
    }
  );

  it("shows only reset-password inside the user's more menu when granted", async () => {
    permissions.add("system:user:resetPwd");
    const wrapper = mountPage(User);
    await flushPromises();
    expect(wrapper.text()).toContain("重置密码");
    expect(wrapper.text()).not.toContain("分配角色");
    expect(wrapper.text()).not.toContain("修改");
    const button = wrapper.findAll("button").find(b => b.text() === "重置密码");
    await button!.trigger("click");
    expect(handleReset).toHaveBeenCalledWith(
      expect.objectContaining({ id: 7 })
    );
  });

  it.each([
    ["user", User],
    ["role", Role],
    ["menu", Menu],
    ["config", Config],
    ["notice", Notice],
    ["dept", Dept],
    ["dict", Dict],
    ["category", Category]
  ] as const)(
    "allows %s creation and edits for an authorized operator",
    async (name, page) => {
      permissions.add("*");
      const wrapper = mountPage(page);
      await flushPromises();
      expect(wrapper.text()).toContain("新增");
      expect(wrapper.text()).toMatch(/修改|编辑/);
      expect(wrapper.text()).toContain("删除");
      const button = wrapper
        .findAll("button")
        .find(b => b.text().startsWith("新增"));
      await button!.trigger("click");
      if (name === "dict") {
        expect(wrapper.find("el-dialog-stub").attributes("modelvalue")).toBe(
          "true"
        );
      } else {
        expect(openDialog).toHaveBeenCalledOnce();
      }
    }
  );
});
