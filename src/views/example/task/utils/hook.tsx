import dayjs from "dayjs";
import editForm from "../form.vue";
import { message } from "@/utils/message";
import { hasPerms } from "@/utils/auth";
import {
  getTaskList,
  createTask,
  updateTask,
  deleteTask,
  startTask,
  completeTask,
  cancelTask
} from "@/api/task";
import { addDialog } from "@/components/ReDialog";
import type { PaginationProps } from "@pureadmin/table";
import { reactive, ref, onMounted, h, toRaw } from "vue";
import type { FormItemProps } from "./types";
import { deviceDetection } from "@pureadmin/utils";
import { latestRequest } from "@/utils/latestRequest";
import { assertOk, EnvelopeError } from "@/utils/http/envelope";
import { TaskStatus, TaskStatusLabel } from "@/types/enums.generated";

const statusTagType: Record<string, "info" | "primary" | "success" | "danger"> =
  {
    [TaskStatus.CREATED]: "info",
    [TaskStatus.IN_PROGRESS]: "primary",
    [TaskStatus.COMPLETED]: "success",
    [TaskStatus.CANCELLED]: "danger"
  };

/** Business failures arrive as HTTP 200 with code≠0; HTTP errors are already toasted by the http interceptor. */
function showFailure(e: unknown) {
  if (e instanceof EnvelopeError) message(e.message, { type: "error" });
}

export function useTask() {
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
    {
      label: "任务ID",
      prop: "id",
      width: 80
    },
    {
      label: "任务标题",
      prop: "title",
      minWidth: 160
    },
    {
      label: "任务描述",
      prop: "description",
      minWidth: 200,
      showOverflowTooltip: true
    },
    {
      label: "状态",
      prop: "status",
      width: 100,
      cellRenderer: ({ row, props }) => (
        <el-tag size={props.size} type={statusTagType[row.status]}>
          {TaskStatusLabel[row.status] ?? row.status}
        </el-tag>
      )
    },
    {
      label: "负责人",
      prop: "ownerName",
      minWidth: 120,
      formatter: ({ ownerName, uid }) => ownerName ?? `用户 ${uid}（已删除）`
    },
    {
      label: "创建时间",
      prop: "createTime",
      minWidth: 160,
      formatter: ({ createTime }) =>
        createTime ? dayjs(createTime).format("YYYY-MM-DD HH:mm:ss") : ""
    },
    {
      label: "操作",
      fixed: "right",
      width: 280,
      slot: "operation"
    }
  ];

  function handleSizeChange(val: number) {
    pagination.pageSize = val;
    void onSearch();
  }

  function handleCurrentChange(val: number) {
    pagination.currentPage = val;
    void onSearch();
  }

  function handleSelectionChange(val) {
    console.log("handleSelectionChange", val);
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
      const { code, data } = await getTaskList({
        ...toRaw(form),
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

  async function handleAction(
    fn: (data: any) => Promise<any>,
    row: any,
    successText: string
  ) {
    try {
      await assertOk(fn({ id: row.id }));
      message(successText, { type: "success" });
      void onSearch();
    } catch (e) {
      showFailure(e);
    }
  }

  function handleStart(row: FormItemProps) {
    void handleAction(startTask, row, `您开始了任务"${row.title}"`);
  }

  function handleComplete(row: FormItemProps) {
    void handleAction(completeTask, row, `您完成了任务"${row.title}"`);
  }

  function handleCancel(row: FormItemProps) {
    void handleAction(cancelTask, row, `您取消了任务"${row.title}"`);
  }

  function openDialog(title = "新增", row?: FormItemProps) {
    addDialog({
      title: `${title}任务`,
      props: {
        formInline: {
          id: row?.id ?? undefined,
          title: row?.title ?? "",
          description: row?.description ?? "",
          uid: row?.uid ?? undefined,
          version: row?.version
        }
      },
      width: "50%",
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
              title === "新增" ? createTask(curData) : updateTask(curData)
            );
            message(`您${title}了任务标题为${curData.title}的这条数据`, {
              type: "success"
            });
            done();
            void onSearch();
          } catch (e) {
            showFailure(e);
          }
        });
      }
    });
  }

  async function handleDelete(row: FormItemProps) {
    try {
      await assertOk(deleteTask({ id: row.id }));
      message(`您删除了任务标题为${row.title}的这条数据`, {
        type: "success"
      });
      void onSearch();
    } catch (e) {
      showFailure(e);
    }
  }

  onMounted(() => {
    void onSearch();
  });

  return {
    form,
    loading,
    columns,
    dataList,
    pagination,
    hasPerms,
    onSearch,
    resetForm,
    openDialog,
    handleDelete,
    handleStart,
    handleComplete,
    handleCancel,
    handleSizeChange,
    handleCurrentChange,
    handleSelectionChange
  };
}
