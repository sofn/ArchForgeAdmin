import dayjs from "dayjs";
import editForm from "../form.vue";
import { message } from "@/utils/message";
import {
  getCmsArticleList,
  createCmsArticle,
  updateCmsArticle,
  deleteCmsArticle,
  publishCmsArticle,
  offlineCmsArticle,
  rejectCmsArticle,
  scheduleCmsArticle
} from "@/api/cms";
import { ElMessageBox } from "element-plus";
import { addDialog } from "@/components/ReDialog";
import type { PaginationProps } from "@pureadmin/table";
import { reactive, ref, onMounted, h, toRaw } from "vue";
import type { FormItemProps } from "./types";
import { deviceDetection } from "@pureadmin/utils";
import { hasPerms } from "@/utils/auth";
import { latestRequest } from "@/utils/latestRequest";
import { assertOk, EnvelopeError } from "@/utils/http/envelope";
import {
  CmsArticleStatus,
  CmsArticleStatusLabel
} from "@/types/enums.generated";

const statusTagType: Record<number, "info" | "success" | "warning" | "danger"> =
  {
    [CmsArticleStatus.DRAFT]: "info",
    [CmsArticleStatus.PUBLISHED]: "success",
    [CmsArticleStatus.OFFLINE]: "warning",
    [CmsArticleStatus.REJECTED]: "danger"
  };

/** Business failures arrive as HTTP 200 with code≠0; HTTP errors are already toasted by the http interceptor. */
function showFailure(e: unknown) {
  if (e instanceof EnvelopeError) message(e.message, { type: "error" });
}

export function useArticle() {
  const form = reactive({
    title: "",
    status: ""
  });

  const formRef = ref();
  const dataList = ref([]);
  const loading = ref(true);
  const searchTicket = latestRequest();
  const pagination = reactive<PaginationProps>({
    total: 0,
    pageSize: 10,
    currentPage: 1,
    background: true
  });

  const columns: TableColumnList = [
    { label: "ID", prop: "id", width: 80 },
    { label: "标题", prop: "title", minWidth: 200 },
    { label: "目录", prop: "categoryName", minWidth: 120 },
    { label: "URL标识", prop: "slug", minWidth: 160 },
    {
      label: "状态",
      prop: "status",
      width: 100,
      cellRenderer: ({ row }) => (
        <el-tooltip
          content={row.rejectReason ?? ""}
          disabled={!row.rejectReason}
          placement="top"
        >
          <el-tag type={statusTagType[row.status]}>
            {CmsArticleStatusLabel[row.status] ?? row.status}
          </el-tag>
        </el-tooltip>
      )
    },
    {
      label: "计划发布",
      prop: "scheduledPublishTime",
      minWidth: 160,
      formatter: ({ scheduledPublishTime }) =>
        scheduledPublishTime
          ? dayjs(scheduledPublishTime).format("YYYY-MM-DD HH:mm:ss")
          : ""
    },
    {
      label: "发布时间",
      prop: "publishTime",
      minWidth: 160,
      formatter: ({ publishTime }) =>
        publishTime ? dayjs(publishTime).format("YYYY-MM-DD HH:mm:ss") : ""
    },
    {
      label: "创建时间",
      prop: "createTime",
      minWidth: 160,
      formatter: ({ createTime }) =>
        createTime ? dayjs(createTime).format("YYYY-MM-DD HH:mm:ss") : ""
    },
    { label: "操作", fixed: "right", width: 340, slot: "operation" }
  ];

  function handleSizeChange(val: number) {
    pagination.pageSize = val;
    void onSearch();
  }

  function handleCurrentChange(val: number) {
    pagination.currentPage = val;
    void onSearch();
  }

  function resetForm(formEl) {
    if (!formEl) return;
    formEl.resetFields();
    void onSearch();
  }

  async function onSearch() {
    const isLatest = searchTicket();
    loading.value = true;
    try {
      const status = form.status === "" ? null : Number(form.status);
      const { code, data } = await getCmsArticleList({
        title: toRaw(form).title,
        status,
        currentPage: pagination.currentPage,
        pageSize: pagination.pageSize
      });
      if (!isLatest()) return;
      if (code === 0) {
        dataList.value = data.list;
        pagination.total = data.total;
        pagination.pageSize = data.pageSize;
        pagination.currentPage = data.currentPage;
      }
    } finally {
      if (isLatest()) loading.value = false;
    }
  }

  function openDialog(title = "新增", row?: FormItemProps) {
    addDialog({
      title: `${title}文章`,
      props: {
        formInline: {
          categoryId: row?.categoryId ?? null,
          title: row?.title ?? "",
          slug: row?.slug ?? "",
          summary: row?.summary ?? "",
          content: row?.content ?? "",
          coverImageFileId: row?.coverImageFileId ?? null,
          coverImageUrl: row?.coverImageUrl ?? "",
          version: row?.version
        }
      },
      width: "60%",
      draggable: true,
      fullscreen: deviceDetection(),
      fullscreenIcon: true,
      closeOnClickModal: false,
      contentRenderer: () => h(editForm, { ref: formRef, formInline: null }),
      beforeSure: (done, { options }) => {
        const FormRef = formRef.value.getRef();
        const curData = options.props.formInline as FormItemProps;
        FormRef.validate(async valid => {
          if (!valid) return;
          try {
            await assertOk(
              title === "新增"
                ? createCmsArticle(curData)
                : updateCmsArticle({ ...curData, id: row?.id })
            );
            message(`您${title}了文章${curData.title}`, { type: "success" });
            done();
            void onSearch();
          } catch (e) {
            showFailure(e);
          }
        });
      }
    });
  }

  async function act(request: Promise<unknown>, successText: string) {
    try {
      await assertOk(request);
      message(successText, { type: "success" });
      void onSearch();
    } catch (e) {
      showFailure(e);
    }
  }

  function handleDelete(row) {
    void act(deleteCmsArticle({ id: row.id }), `您删除了文章${row.title}`);
  }

  function handlePublish(row) {
    void act(publishCmsArticle(row.id, row.version), `已发布文章${row.title}`);
  }

  function handleOffline(row) {
    void act(offlineCmsArticle(row.id), `已下线文章${row.title}`);
  }

  async function handleReject(row) {
    let reason: string;
    try {
      const { value } = await ElMessageBox.prompt(
        "退回原因会显示给作者",
        `退回文章${row.title}`,
        {
          inputType: "textarea",
          confirmButtonText: "退回",
          cancelButtonText: "取消",
          inputValidator: v =>
            (!!v && v.trim().length > 0 && v.length <= 500) ||
            "请填写原因（500 字以内）"
        }
      );
      reason = value.trim();
    } catch {
      return; // 用户取消
    }
    void act(rejectCmsArticle(row.id, reason), `已退回文章${row.title}`);
  }

  async function handleSchedule(row) {
    let publishAt: string;
    try {
      const { value } = await ElMessageBox.prompt(
        "到点后由定时任务发布（按服务器时间 Asia/Shanghai）",
        `定时发布文章${row.title}`,
        {
          inputType: "datetime-local",
          confirmButtonText: "确定",
          cancelButtonText: "取消",
          inputValidator: v =>
            (!!v && dayjs(v).isAfter(dayjs())) || "请选择一个晚于现在的时间"
        }
      );
      publishAt = dayjs(value).format("YYYY-MM-DD HH:mm:ss");
    } catch {
      return; // 用户取消
    }
    void act(
      scheduleCmsArticle(row.id, publishAt),
      `文章${row.title}将在 ${publishAt} 发布`
    );
  }

  function handleCancelSchedule(row) {
    void act(
      scheduleCmsArticle(row.id, null),
      `已取消文章${row.title}的定时发布`
    );
  }

  onMounted(() => onSearch());

  return {
    form,
    loading,
    columns,
    dataList,
    pagination,
    onSearch,
    resetForm,
    openDialog,
    handleDelete,
    handlePublish,
    handleOffline,
    handleReject,
    handleSchedule,
    handleCancelSchedule,
    handleSizeChange,
    handleCurrentChange,
    hasPerms
  };
}
