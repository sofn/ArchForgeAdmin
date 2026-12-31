import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, h } from "vue";

const state = vi.hoisted(() => ({
  permissions: new Set<string>(),
  list: vi.fn(),
  designerList: vi.fn(),
  detail: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  export: vi.fn(),
  import: vi.fn(),
  dialog: vi.fn(),
  designerEnabled: false
}));
vi.mock("@/utils/auth", () => ({
  hasPerms: (value: string | string[]) =>
    state.permissions.has("*") ||
    (Array.isArray(value) ? value : [value]).every(p =>
      state.permissions.has(p)
    )
}));
vi.mock("@/api/metaTable", () => ({
  getMetaDataList: vi.fn(async () => ({
    code: 0,
    data: { list: [], total: 0, currentPage: 1, pageSize: 10 }
  })),
  getMetaTableList: state.list,
  getMetaTableDesignerList: state.designerList,
  getMetaTableDetail: state.detail,
  createMetaData: state.create,
  updateMetaData: state.update,
  deleteMetaData: state.remove,
  exportMetaData: state.export,
  importMetaData: state.import,
  copyMetaTable: vi.fn(),
  deleteMetaTable: vi.fn(),
  checkDeleteMetaTable: vi.fn()
}));
vi.mock("@/api/user", () => ({
  getLoginConfig: async () => ({
    code: 0,
    data: { designerEnabled: state.designerEnabled }
  })
}));
vi.mock("@/utils/dict", () => ({
  useDict: () => ({ dictMap: {}, loadDict: vi.fn(), getDictLabel: vi.fn() })
}));
vi.mock("@/utils/message", () => ({ message: vi.fn() }));
vi.mock("@/components/ReDialog", () => ({
  addDialog: state.dialog,
  closeDialog: vi.fn()
}));
vi.mock("@/components/ReIcon/src/hooks", () => ({
  useRenderIcon: () => undefined
}));
vi.mock("@pureadmin/utils", () => ({ deviceDetection: () => false }));
vi.mock("@/components/RePureTableBar", () => ({
  PureTableBar: {
    template:
      '<div><slot name="buttons" /><slot :size="\'default\'" :dynamicColumns="[]" /></div>'
  }
}));
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/store/modules/multiTags", () => ({
  useMultiTagsStoreHook: () => ({ handleTags: vi.fn() })
}));

import DataManage from "./data/index.vue";
import { useMetaData } from "./data/utils/hook";
import { useMetaTable } from "./utils/hook";
import { hasMetaPermission } from "./permissions";

const slot = { template: "<div><slot /></div>" };
const stubs = {
  "el-form": slot,
  "el-form-item": slot,
  "el-input": true,
  "el-button": { template: "<button><slot /></button>" },
  "el-button-group": slot,
  "el-select": slot,
  "el-option": true,
  "el-popconfirm": { template: '<div><slot name="reference" /></div>' },
  "pure-table": {
    template:
      '<div><slot name="operation" :row="{ id: 7 }" size="default" /></div>'
  }
};

beforeEach(() => {
  vi.clearAllMocks();
  state.permissions.clear();
  state.designerEnabled = false;
  const page = {
    code: 0,
    data: { list: [], total: 0, currentPage: 1, pageSize: 10 }
  };
  state.list.mockResolvedValue(page);
  state.designerList.mockResolvedValue(page);
});

describe("runtime table permissions", () => {
  it("keeps table grants separate and rejects malformed targets even for administrators", () => {
    state.permissions.add("inventory:list");
    expect(hasMetaPermission("inventory", "list")).toBe(true);
    expect(hasMetaPermission("other", "list")).toBe(false);
    expect(hasMetaPermission("inventory", "edit")).toBe(false);
    state.permissions.add("*");
    expect(hasMetaPermission("other", "import")).toBe(true);
    expect(hasMetaPermission("inventory:list", "edit")).toBe(false);
  });

  it("accepts a table wildcard for every action without granting another table", () => {
    state.permissions.add("inventory:*");
    for (const action of [
      "list",
      "add",
      "edit",
      "remove",
      "import",
      "export"
    ] as const) {
      expect(hasMetaPermission("inventory", action)).toBe(true);
      expect(hasMetaPermission("other", action)).toBe(false);
    }
  });

  it("shows wildcard-authorized writes only for the granted table", async () => {
    state.permissions.add("inventory:*");
    for (const tableCode of ["inventory", "other"]) {
      const wrapper = mount(DataManage, {
        props: { tableCode, columns: [], allColumns: [] },
        global: { stubs }
      });
      await flushPromises();
      for (const action of ["新增数据", "修改", "删除", "导入", "导出"]) {
        expect(wrapper.text().includes(action)).toBe(tableCode === "inventory");
      }
      wrapper.unmount();
    }
  });

  it("renders writes for the target table and keeps import separate from add", async () => {
    state.permissions.add("inventory:list");
    state.permissions.add("inventory:add");
    const wrapper = mount(DataManage, {
      props: { tableCode: "inventory", columns: [], allColumns: [] },
      global: { stubs }
    });
    await flushPromises();
    expect(wrapper.text()).toContain("新增数据");
    expect(wrapper.text()).not.toContain("导入");
    expect(wrapper.text()).not.toContain("修改");
    expect(wrapper.text()).not.toContain("删除");
    wrapper.unmount();
    state.permissions.add("inventory:import");
    const importer = mount(DataManage, {
      props: { tableCode: "inventory", columns: [], allColumns: [] },
      global: { stubs }
    });
    await flushPromises();
    expect(importer.text()).toContain("导入");
    importer.unmount();
  });

  it("guards direct hook actions when UI handlers are invoked without grants", async () => {
    let actions: ReturnType<typeof useMetaData>;
    const wrapper = mount(
      defineComponent({
        setup() {
          actions = useMetaData("inventory", "库存", [], []);
          return () => h("div");
        }
      })
    );
    actions.openDataForm();
    actions.openDataForm("修改", { id: 7 });
    await actions.handleDeleteData({ id: 7 });
    await actions.handleExport();
    actions.handleImport();
    expect(state.dialog).not.toHaveBeenCalled();
    for (const api of [
      state.create,
      state.update,
      state.remove,
      state.export,
      state.import
    ]) {
      expect(api).not.toHaveBeenCalled();
    }
    wrapper.unmount();
  });
});

describe("metadata designer and runtime catalog", () => {
  it("keeps the newest mode response and resets pagination when switching", async () => {
    state.permissions.add("meta-table:list");
    state.designerEnabled = true;
    let actions: ReturnType<typeof useMetaTable>;
    const wrapper = mount(
      defineComponent({
        setup() {
          actions = useMetaTable();
          return () => h("div");
        }
      })
    );
    await flushPromises();
    let finishDesigner: (value: unknown) => void;
    state.designerList.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishDesigner = resolve;
        })
    );
    actions.mode.value = "designer";
    const oldSearch = actions.onSearch();
    actions.mode.value = "runtime";
    actions.pagination.currentPage = 3;
    state.list.mockResolvedValueOnce({
      code: 0,
      data: {
        list: [{ tableCode: "inventory", status: 1 }],
        total: 1,
        currentPage: 1,
        pageSize: 10
      }
    });
    await actions.onModeChange();
    finishDesigner({
      code: 0,
      data: {
        list: [{ tableCode: "disabled", status: 0 }],
        total: 1,
        currentPage: 3,
        pageSize: 10
      }
    });
    await oldSearch;
    expect(actions.dataList.value).toEqual([
      { tableCode: "inventory", status: 1 }
    ]);
    expect(actions.pagination.currentPage).toBe(1);
    wrapper.unmount();
  });

  it("uses runtime reads by default and the dedicated designer list only when deployed and granted", async () => {
    state.permissions.add("meta-table:list");
    state.designerEnabled = true;
    let actions: ReturnType<typeof useMetaTable>;
    const wrapper = mount(
      defineComponent({
        setup() {
          actions = useMetaTable();
          return () => h("div");
        }
      })
    );
    await flushPromises();
    expect(state.list).toHaveBeenCalledOnce();
    expect(actions.designerAvailable.value).toBe(true);
    actions.mode.value = "designer";
    await actions.onSearch();
    expect(state.designerList).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it("does not expose data navigation from designer permission alone", async () => {
    state.permissions.add("meta-table:list");
    let actions: ReturnType<typeof useMetaTable>;
    const wrapper = mount(
      defineComponent({
        setup() {
          actions = useMetaTable();
          return () => h("div");
        }
      })
    );
    await flushPromises();
    expect(actions.designerAvailable.value).toBe(false);
    await actions.openDataDialog({ tableCode: "inventory", tableName: "库存" });
    expect(state.detail).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
