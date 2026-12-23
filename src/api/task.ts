import { http } from "@/utils/http";
import type { OpResult } from "@/types/contract";

/** 获取任务列表 */
export const getTaskList = (data?: object) => {
  return http.request<OpResult<"/admin/task", "post">>("post", "/admin/task", {
    data
  });
};

/** 创建任务 */
export const createTask = (data?: object) => {
  return http.request<OpResult<"/admin/task/create", "post">>(
    "post",
    "/admin/task/create",
    { data }
  );
};

/** 更新任务 */
export const updateTask = (data?: object) => {
  return http.request<OpResult<"/admin/task/update", "put">>(
    "put",
    "/admin/task/update",
    { data }
  );
};

/** 删除任务 */
export const deleteTask = (data?: object) => {
  return http.request<OpResult<"/admin/task/delete", "post">>(
    "post",
    "/admin/task/delete",
    { data }
  );
};

/** 开始任务 */
export const startTask = (data?: object) => {
  return http.request<OpResult<"/admin/task/start", "post">>(
    "post",
    "/admin/task/start",
    { data }
  );
};

/** 完成任务 */
export const completeTask = (data?: object) => {
  return http.request<OpResult<"/admin/task/complete", "post">>(
    "post",
    "/admin/task/complete",
    { data }
  );
};

/** 取消任务 */
export const cancelTask = (data?: object) => {
  return http.request<OpResult<"/admin/task/cancel", "post">>(
    "post",
    "/admin/task/cancel",
    { data }
  );
};
