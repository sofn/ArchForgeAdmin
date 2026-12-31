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

export const getTotpStatus = () =>
  http.request<OpResult<"/admin/user/totp", "get">>("get", "/admin/user/totp");

export const setupTotp = (data: OpBody<"/admin/user/totp/setup", "post">) =>
  http.request<OpResult<"/admin/user/totp/setup", "post">>(
    "post",
    "/admin/user/totp/setup",
    { data }
  );

export const confirmTotp = (data: OpBody<"/admin/user/totp/confirm", "post">) =>
  http.request<OpResult<"/admin/user/totp/confirm", "post">>(
    "post",
    "/admin/user/totp/confirm",
    { data }
  );

export type TotpFactorRequest = OpBody<"/admin/user/totp/disable", "post">;

export const disableTotp = (data: TotpFactorRequest) =>
  http.request<OpResult<"/admin/user/totp/disable", "post">>(
    "post",
    "/admin/user/totp/disable",
    { data }
  );

export const rotateTotpRecovery = (data: TotpFactorRequest) =>
  http.request<OpResult<"/admin/user/totp/recovery-codes", "post">>(
    "post",
    "/admin/user/totp/recovery-codes",
    { data }
  );
