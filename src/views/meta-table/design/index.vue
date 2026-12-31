<script setup lang="ts">
import { ref, onMounted, h } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useMultiTagsStoreHook } from "@/store/modules/multiTags";
import TableForm from "../form/TableForm.vue";
import SchemaPreviewContent from "./SchemaPreviewContent.vue";
import {
  createMetaTable,
  updateMetaTable,
  previewMetaTableSchema,
  getMetaTableDefinition
} from "@/api/metaTable";
import type { SchemaPreview } from "@/api/metaTable";
import { message } from "@/utils/message";
import { assertOk, EnvelopeError } from "@/utils/http/envelope";
import { addDialog } from "@/components/ReDialog";
import { deviceDetection } from "@pureadmin/utils";
import type { MetaTable } from "../utils/types";

defineOptions({
  name: "MetaTableDesign"
});

const route = useRoute();
const router = useRouter();
const tableFormRef = ref();
const formInline = ref<MetaTable>({
  tableCode: "",
  tableName: "",
  description: "",
  tablePrefix: "meta_",
  status: 1,
  columns: []
});
const isEdit = ref(false);
const tableCode = ref<string | undefined>(undefined);

onMounted(async () => {
  const queryCode = route.query.tableCode;
  if (typeof queryCode === "string" && queryCode) {
    isEdit.value = true;
    tableCode.value = queryCode;
    const { code, data } = await getMetaTableDefinition(queryCode);
    if (code === 0) {
      formInline.value = {
        ...(data as MetaTable),
        columns: data.columns ?? []
      };
    }
  } else if (route.query.id) {
    // 升级前的书签/标签页用数字 id 定位元表格，现在 API 只认 tableCode：别落进"新增"表单让人误以为是新建
    message("该链接使用旧版编号，已失效；请从元表格列表重新进入", {
      type: "warning"
    });
    closeTabAndBack();
  }
});

async function submitUpdate(curData: MetaTable, force = false) {
  await assertOk(updateMetaTable(tableCode.value!, { ...curData, force }));
  message(`已修改元表格"${curData.tableName}"`, { type: "success" });
  closeTabAndBack();
}

/** 有结构变更时弹出 diff 预览（含违规行数/处置方式），确认后才提交。 */
function openPreviewDialog(curData: MetaTable, preview: SchemaPreview) {
  addDialog({
    title: `Schema 变更预览（${preview.changes.length} 项）`,
    props: { preview },
    width: "60%",
    draggable: true,
    fullscreen: deviceDetection(),
    fullscreenIcon: true,
    closeOnClickModal: false,
    contentRenderer: () => h(SchemaPreviewContent, { preview }),
    beforeSure: async done => {
      try {
        await submitUpdate(curData, true);
        done();
      } catch (e) {
        if (e instanceof EnvelopeError) {
          message(e.message, { type: "error" });
        }
      }
    }
  });
}

async function saveEdit(curData: MetaTable) {
  const preview = await assertOk(
    previewMetaTableSchema(tableCode.value!, curData)
  );
  const changes = preview.data?.changes ?? [];
  if (changes.length === 0) {
    await submitUpdate(curData);
    return;
  }
  openPreviewDialog(curData, {
    changes,
    dangerous: preview.data?.dangerous ?? false
  });
}

async function handleSave() {
  const formRef = tableFormRef.value?.getRef();
  if (!formRef) return;
  formRef.validate(async valid => {
    if (!valid) return;
    const curData = tableFormRef.value.getForm() as MetaTable;
    if (!curData.columns || curData.columns.length === 0) {
      message("请至少配置一个字段", { type: "warning" });
      return;
    }
    try {
      if (isEdit.value && tableCode.value) {
        await saveEdit(curData);
      } else {
        await assertOk(createMetaTable(curData));
        message(`已新增元表格"${curData.tableName}"`, { type: "success" });
        closeTabAndBack();
      }
    } catch (e) {
      // HTTP errors are toasted by the http interceptor; envelope failures here
      if (e instanceof EnvelopeError) message(e.message, { type: "error" });
    }
  });
}

function handleBack() {
  closeTabAndBack();
}

function closeTabAndBack() {
  const currentPath = route.path;
  useMultiTagsStoreHook().handleTags("splice", currentPath);
  void router.push("/meta-table/index");
}
</script>

<template>
  <div class="main">
    <el-card shadow="never">
      <template #header>
        <div class="flex-bc">
          <span class="font-medium">{{
            isEdit ? "修改元表格" : "新增元表格"
          }}</span>
          <div class="flex gap-2">
            <el-button @click="handleBack">返回</el-button>
            <el-button type="primary" @click="handleSave">保存</el-button>
          </div>
        </div>
      </template>
      <TableForm
        ref="tableFormRef"
        :form-inline="formInline"
        :editing="isEdit"
      />
    </el-card>
  </div>
</template>
