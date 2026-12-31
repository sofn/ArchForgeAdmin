import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent } from "vue";
import ElementPlus from "element-plus";

const mocks = vi.hoisted(() => ({
  definition: vi.fn(),
  preview: vi.fn(),
  update: vi.fn(),
  dialog: vi.fn(),
  push: vi.fn(),
  tags: vi.fn()
}));

vi.mock("vue-router", () => ({
  useRoute: () => ({
    query: { tableCode: "orders" },
    path: "/meta-table/design"
  }),
  useRouter: () => ({ push: mocks.push })
}));
vi.mock("@/store/modules/multiTags", () => ({
  useMultiTagsStoreHook: () => ({ handleTags: mocks.tags })
}));
vi.mock("@/api/metaTable", () => ({
  getMetaTableDefinition: mocks.definition,
  previewMetaTableSchema: mocks.preview,
  updateMetaTable: mocks.update,
  createMetaTable: vi.fn()
}));
vi.mock("@/components/ReDialog", () => ({ addDialog: mocks.dialog }));
vi.mock("@/utils/message", () => ({ message: vi.fn() }));
vi.mock("@pureadmin/utils", () => ({ deviceDetection: () => false }));
vi.mock("./SchemaPreviewContent.vue", () => ({
  default: defineComponent({ render: () => null })
}));
vi.mock("../form/TableForm.vue", () => ({
  default: defineComponent({
    props: ["formInline"],
    setup(props, { expose }) {
      expose({
        getRef: () => ({
          validate: (cb: (valid: boolean) => void) => cb(true)
        }),
        getForm: () => props.formInline
      });
      return () => null;
    }
  })
}));

import DesignPage from "./index.vue";

const definition = {
  tableCode: "orders",
  tableName: "订单",
  columns: [{ columnCode: "name", columnName: "名称", dataType: "STRING" }]
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.definition.mockResolvedValue({ code: 0, data: definition });
  mocks.update.mockResolvedValue({ code: 0, data: true });
});

async function save() {
  const wrapper = mount(DesignPage, { global: { plugins: [ElementPlus] } });
  await flushPromises();
  await wrapper.findAll("button")[1].trigger("click");
  await flushPromises();
  return wrapper;
}

describe("designer schema confirmation", () => {
  it("waits for confirmation and then sends force true", async () => {
    mocks.preview.mockResolvedValue({
      code: 0,
      data: { changes: [{ type: "DROP_COLUMN" }], dangerous: true }
    });
    const wrapper = await save();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.dialog).toHaveBeenCalledOnce();
    const done = vi.fn();
    const options = mocks.dialog.mock.calls[0][0] as {
      beforeSure: (done: () => void) => Promise<void>;
    };

    await options.beforeSure(done);

    expect(mocks.update).toHaveBeenCalledWith("orders", {
      ...definition,
      force: true
    });
    expect(done).toHaveBeenCalledOnce();
    wrapper.unmount();
  });

  it("saves an unchanged schema without force", async () => {
    mocks.preview.mockResolvedValue({
      code: 0,
      data: { changes: [], dangerous: false }
    });
    const wrapper = await save();

    expect(mocks.dialog).not.toHaveBeenCalled();
    expect(mocks.update).toHaveBeenCalledWith("orders", {
      ...definition,
      force: false
    });
    wrapper.unmount();
  });
});
