import { http } from "@/utils/http";
import type { OpBody, OpResult, Schema } from "@/types/contract";

export type UserProfile = Schema<"UserResponse">;

export const getMyProfile = () =>
  http.request<OpResult<"/admin/auth/getLoginUserInfo", "get">>(
    "get",
    "/admin/auth/getLoginUserInfo"
  );

export type ChangeMyPasswordRequest = OpBody<
  "/admin/user/change-password",
  "post"
>;

export const changeMyPassword = (data: ChangeMyPasswordRequest) =>
  http.request<OpResult<"/admin/user/change-password", "post">>(
    "post",
    "/admin/user/change-password",
    { data }
  );
