import { defineStore } from "pinia";
import {
  type userType,
  store,
  router,
  resetRouter,
  routerArrays,
  storageLocal
} from "../utils";
import {
  type UserResult,
  type RefreshTokenResult,
  getLogin,
  logoutApi,
  refreshTokenApi,
  verifyTotpLogin,
  type TotpLoginRequest
} from "@/api/user";
import { getMyProfile } from "@/api/profile";
import { EnvelopeError } from "@/utils/http/envelope";
import { useMultiTagsStoreHook } from "./multiTags";
import {
  getStoredUserInfo,
  getToken,
  setToken,
  removeToken,
  updatePasswordChangeRequired
} from "@/utils/auth";

export const useUserStore = defineStore("pure-user", {
  state: (): userType => ({
    passwordChangeRequired:
      getStoredUserInfo()?.passwordChangeRequired ?? false,
    accountStateLoaded: false,
    // 头像
    avatar: getStoredUserInfo()?.avatar ?? "",
    // 用户名
    username: getStoredUserInfo()?.username ?? "",
    // 昵称
    nickname: getStoredUserInfo()?.nickname ?? "",
    // 页面级别权限
    roles: getStoredUserInfo()?.roles ?? [],
    // 按钮级别权限
    permissions: getStoredUserInfo()?.permissions ?? [],
    // 是否勾选了登录页的免登录
    isRemembered: false,
    // 登录页的免登录存储几天，默认7天
    loginDay: 7
  }),
  actions: {
    SET_PASSWORD_CHANGE_REQUIRED(required: boolean) {
      this.passwordChangeRequired = required;
    },
    acceptLogin(response: UserResult) {
      if (response.code !== 0)
        throw new EnvelopeError(response.message || "登录失败", response.code);
      const data = response.data;
      if (data.totpRequired) {
        if (!/^[a-f0-9]{32}$/.test(data.challengeId || ""))
          throw new Error("验证挑战无效，请重新登录");
        return response;
      }
      const { accessToken, refreshToken } = data;
      if (!accessToken?.trim() || !refreshToken?.trim())
        throw new Error("登录令牌缺失，请重新登录");
      const required = data.passwordChangeRequired === true;
      setToken({
        ...data,
        accessToken,
        refreshToken,
        expires: data.expires || "",
        roles: required ? [] : data.roles || [],
        permissions: required ? [] : data.permissions || []
      });
      this.passwordChangeRequired = required;
      this.accountStateLoaded = true;
      return response;
    },
    async verifyTotpChallenge(data: TotpLoginRequest) {
      return this.acceptLogin(await verifyTotpLogin(data));
    },
    async loadAccountState() {
      if (this.accountStateLoaded) return;
      const response = await getMyProfile();
      if (
        response.code !== 0 ||
        typeof response.data.passwordChangeRequired !== "boolean"
      ) {
        throw new Error(response.message || "账号状态加载失败");
      }
      updatePasswordChangeRequired(response.data.passwordChangeRequired);
      this.passwordChangeRequired = response.data.passwordChangeRequired;
      this.accountStateLoaded = true;
    },
    /** 存储头像 */
    SET_AVATAR(avatar: string) {
      this.avatar = avatar;
    },
    /** 存储用户名 */
    SET_USERNAME(username: string) {
      this.username = username;
    },
    /** 存储昵称 */
    SET_NICKNAME(nickname: string) {
      this.nickname = nickname;
    },
    /** 存储角色 */
    SET_ROLES(roles: Array<string>) {
      this.roles = roles;
    },
    /** 存储按钮级别权限 */
    SET_PERMS(permissions: Array<string>) {
      this.permissions = permissions;
    },
    /** 存储是否勾选了登录页的免登录 */
    SET_ISREMEMBERED(bool: boolean) {
      this.isRemembered = bool;
    },
    /** 设置登录页的免登录存储几天 */
    SET_LOGINDAY(value: number) {
      this.loginDay = Number(value);
    },
    /** 登入 */
    async loginByUsername(data: object) {
      return this.acceptLogin(await getLogin(data));
    },
    /** 登出：默认通知后端销毁当前会话与 refreshToken，无论接口成功与否都清理本地状态 */
    async logOut(options?: { remote?: boolean }) {
      const remote = options?.remote ?? true;
      const token = getToken();
      if (remote && token?.accessToken) {
        try {
          await logoutApi(
            token.refreshToken ? { refreshToken: token.refreshToken } : {}
          );
        } catch {
          // 服务端会话可能已过期或网络不可达，仍然继续清理本地状态
        }
      }
      this.passwordChangeRequired = false;
      this.accountStateLoaded = false;
      this.avatar = "";
      this.username = "";
      this.nickname = "";
      this.roles = [];
      this.permissions = [];
      removeToken();
      storageLocal().removeItem("async-routes");
      useMultiTagsStoreHook().handleTags("equal", [...routerArrays]);
      resetRouter();
      void router.push("/login");
    },
    /** 刷新`token` */
    async handRefreshToken(data) {
      return new Promise<RefreshTokenResult>((resolve, reject) => {
        refreshTokenApi(data)
          .then(data => {
            if (data.code === 0) {
              setToken(data.data);
              resolve(data);
            } else {
              reject(data.message);
            }
          })
          .catch(error => {
            reject(error);
          });
      });
    }
  }
});

export function useUserStoreHook() {
  return useUserStore(store);
}
