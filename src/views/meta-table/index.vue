<script setup lang="ts">
import { useMetaTable } from "./utils/hook";
import { PureTableBar } from "@/components/RePureTableBar";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import { generateMetaTableCode } from "@/api/metaTable";
import { message } from "@/utils/message";
import { assertOk, EnvelopeError } from "@/utils/http/envelope";
import { ElMessageBox } from "element-plus";
import { ref } from "vue";

import Delete from "~icons/ep/delete";
import EditPen from "~icons/ep/edit-pen";
import Document from "~icons/ep/document";
import ViewIcon from "~icons/ep/view";
import AddFill from "~icons/ri/add-circle-line";
import Refresh from "~icons/ep/refresh";

defineOptions({
  name: "MetaTable"
});

const formRef = ref();

const {
  form,
  loading,
  columns,
  dataList,
  pagination,
  hasPerms,
  hasMetaPermission,
  designerAvailable,
  mode,
  onSearch,
  onModeChange,
  resetForm,
  openTableTab,
  handleCopy,
  handleDelete,
  openDataDialog,
  openImportDialog,
  handleSizeChange,
  handleCurrentChange
} = useMetaTable();

const handleGenerate = async (row: any) => {
  try {
    await ElMessageBox.confirm(
      `即将生成表格 ${row.tableName}（${row.tableCode}）的前后端代码`,
      "生成代码",
      { confirmButtonText: "确认", cancelButtonText: "取消", type: "warning" }
    );
    const { data } = await assertOk(
      generateMetaTableCode(row.tableCode, {
        backendDir: `ArchForge/example/${row.tableCode}`,
        frontendDir: `ArchForgeAdmin/src/views/${row.tableCode}`,
        overwrite: false
      })
    );
    const skipped = data.skippedFiles ?? [];
    if (skipped.length > 0) {
      message(
        `代码生成完成：共 ${data.files} 个文件；已跳过 ${skipped.length} 个已修改文件（${skipped.join("、")}）`,
        { type: "warning", duration: 6000 }
      );
    } else {
      message(
        `代码生成成功：后端 ${data.backendDir}，前端 ${data.frontendDir}，共 ${data.files} 个文件`,
        { type: "success" }
      );
    }
  } catch (e) {
    // HTTP errors are toasted by the http interceptor; envelope failures and
    // ElMessageBox cancel land here — only envelope failures carry feedback
    if (e instanceof EnvelopeError) message(e.message, { type: "error" });
  }
};
</script>

<template>
  <div class="main">
    <el-radio-group
      v-if="designerAvailable"
      v-model="mode"
      class="mb-4"
      @change="onModeChange"
    >
      <el-radio-button value="runtime">表格数据</el-radio-button>
      <el-radio-button value="designer">设计管理</el-radio-button>
    </el-radio-group>
    <el-form
      ref="formRef"
      :inline="true"
      :model="form"
      class="search-form bg-bg_color w-full pl-8 pt-3 overflow-auto"
    >
      <el-form-item label="搜索：" prop="keyword">
        <el-input
          v-model="form.keyword"
          placeholder="表格编码/名称"
          clearable
          class="w-45!"
        />
      </el-form-item>
      <el-form-item>
        <el-button
          type="primary"
          :icon="useRenderIcon('ri/search-line')"
          :loading="loading"
          @click="onSearch"
        >
          搜索
        </el-button>
        <el-button :icon="useRenderIcon(Refresh)" @click="resetForm(formRef)">
          重置
        </el-button>
      </el-form-item>
    </el-form>

    <PureTableBar title="元表格" :columns="columns" @refresh="onSearch">
      <template #buttons>
        <el-button
          v-if="mode === 'designer' && designerAvailable"
          v-perms="['meta-table:add']"
          type="primary"
          :icon="useRenderIcon(AddFill)"
          @click="openTableTab()"
        >
          新增表格
        </el-button>
        <el-button
          v-if="mode === 'designer' && designerAvailable"
          v-perms="['meta-table:add']"
          :icon="useRenderIcon('ri/database-2-line')"
          @click="openImportDialog"
        >
          导入已有表
        </el-button>
      </template>
      <template v-slot="{ size, dynamicColumns }">
        <pure-table
          align-whole="center"
          showOverflowTooltip
          table-layout="auto"
          :loading="loading"
          :size="size"
          adaptive
          :adaptiveConfig="{ offsetBottom: 108 }"
          :data="dataList"
          :columns="dynamicColumns"
          :pagination="{ ...pagination, size }"
          :header-cell-style="{
            background: 'var(--el-fill-color-light)',
            color: 'var(--el-text-color-primary)'
          }"
          @page-size-change="handleSizeChange"
          @page-current-change="handleCurrentChange"
        >
          <template #operation="{ row }">
            <el-button
              v-if="
                mode === 'designer' &&
                designerAvailable &&
                hasPerms(['meta-table:edit'])
              "
              class="reset-margin"
              link
              type="primary"
              :size="size"
              :icon="useRenderIcon(EditPen)"
              @click="openTableTab('修改', row)"
            >
              修改
            </el-button>
            <el-button
              v-if="
                mode === 'designer' &&
                designerAvailable &&
                hasPerms(['meta-table:add'])
              "
              class="reset-margin"
              link
              type="primary"
              :size="size"
              :icon="useRenderIcon(Document)"
              @click="handleCopy(row)"
            >
              复制
            </el-button>
            <el-button
              v-if="
                hasMetaPermission(row.tableCode, 'list') && row.status === 1
              "
              class="reset-margin"
              link
              type="primary"
              :size="size"
              :icon="useRenderIcon(ViewIcon)"
              @click="openDataDialog(row)"
            >
              数据
            </el-button>
            <el-button
              v-if="
                mode === 'designer' &&
                designerAvailable &&
                hasPerms(['meta-table:generate'])
              "
              class="reset-margin"
              link
              type="primary"
              :size="size"
              :icon="useRenderIcon('ri/code-box-line')"
              @click="handleGenerate(row)"
            >
              生成代码
            </el-button>
            <el-popconfirm
              v-if="
                mode === 'designer' &&
                designerAvailable &&
                hasPerms(['meta-table:remove'])
              "
              :title="`是否确认删除表格 ${row.tableName}`"
              @confirm="handleDelete(row)"
            >
              <template #reference>
                <el-button
                  class="reset-margin"
                  link
                  type="primary"
                  :size="size"
                  :icon="useRenderIcon(Delete)"
                >
                  删除
                </el-button>
              </template>
            </el-popconfirm>
          </template>
        </pure-table>
      </template>
    </PureTableBar>
  </div>
</template>

<style lang="scss" scoped>
.search-form {
  :deep(.el-form-item) {
    margin-bottom: 12px;
  }
}
</style>
