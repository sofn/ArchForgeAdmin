import Cookies from "js-cookie";
import { useUserStoreHook } from "@/store/modules/user";
import {
  storageLocal,
  storageSession,
  isString,
  isIncludeAllChildren
} from "@pureadmin/utils";

export interface DataInfo<T> {
  passwordChangeRequired?: boolean;
  /** token */
  accessToken: string;
  /** `accessToken`的过期时间（时间戳） */
  expires: T;
  /** 用于调用刷新accessToken的接口时所需的token */
  refreshToken: string;
  /** 头像 */
  avatar?: string;
  /** 用户名 */
  username?: string;
  /** 昵称 */
  nickname?: string;
  /** 当前登录用户的角色 */
  roles?: Array<string>;
  /** 当前登录用户的按钮级别权限 */
  permissions?: Array<string>;
}

export const userKey = "user-info";
export const TokenKey = "authorized-token";
/**
 * 通过`multiple-tabs`是否在`cookie`中，判断用户是否已经登录系统，
 * 从而支持多标签页打开已经登录的系统后无需再登录。
 * 浏览器完全关闭后`multiple-tabs`将自动从`cookie`中销毁，
 * 再次打开浏览器需要重新登录系统
 * */
export const multipleTabsKey = "multiple-tabs";

/**
 * 令牌 cookie 只由本 SPA 的脚本读取、再放进 Authorization 头，从不需要随跨站请求发出：
 * 固定 SameSite=Strict，HTTPS 下加 Secure（纯 HTTP 的本地开发不加，否则浏览器会丢弃它）。
 * HttpOnly 无法由脚本设置，要彻底防 XSS 读 token 需要 BFF（另立项）。
 */
function cookieAttributes(): Cookies.CookieAttributes {
  return { sameSite: "strict", secure: window.location.protocol === "https:" };
}

/** 获取已存储的用户元信息（优先 sessionStorage，其次 localStorage） */
export function getStoredUserInfo(): DataInfo<number> | null {
  return (
    storageSession().getItem<DataInfo<number>>(userKey) ??
    storageLocal().getItem<DataInfo<number>>(userKey) ??
    null
  );
}

/** 获取`token` */
export function getToken(): DataInfo<number> | null {
  const raw = Cookies.get(TokenKey);
  if (raw) {
    try {
      return JSON.parse(raw) as DataInfo<number>;
    } catch {
      Cookies.remove(TokenKey);
    }
  }
  return getStoredUserInfo();
}

/**
 * @description 设置`token`以及一些必要信息并采用无感刷新`token`方案
 * 无感刷新：后端返回`accessToken`（访问接口使用的`token`）、`refreshToken`（用于调用刷新`accessToken`的接口时所需的`token`，`refreshToken`的过期时间（比如30天）应大于`accessToken`的过期时间（比如2小时））、`expires`（`accessToken`的过期时间）
 * 将`accessToken`、`expires`、`refreshToken`这三条信息放在key值为authorized-token的cookie里（过期自动销毁）
 * 将`avatar`、`username`、`nickname`、`roles`、`permissions`、`refreshToken`、`expires`这七条信息放在key值为`user-info`的localStorage里（利用`multipleTabsKey`当浏览器完全关闭后自动销毁）
 */
export function setToken(data: DataInfo<string>) {
  let expires = 0;
  const { accessToken, refreshToken } = data;
  if (!accessToken?.trim() || !refreshToken?.trim()) {
    throw new Error("登录令牌缺失，请重新登录");
  }
  const passwordChangeRequired =
    data.passwordChangeRequired ??
    getStoredUserInfo()?.passwordChangeRequired ??
    false;
  const { isRemembered, loginDay } = useUserStoreHook();
  expires = new Date(data.expires).getTime(); // 如果后端直接设置时间戳，将此处代码改为expires = data.expires，然后把上面的DataInfo<Date>改成DataInfo<number>即可
  const cookieString = JSON.stringify({
    accessToken,
    expires,
    refreshToken,
    passwordChangeRequired
  });

  expires > 0
    ? Cookies.set(TokenKey, cookieString, {
        ...cookieAttributes(),
        expires: (expires - Date.now()) / 86400000
      })
    : Cookies.set(TokenKey, cookieString, cookieAttributes());

  Cookies.set(
    multipleTabsKey,
    "true",
    isRemembered
      ? {
          ...cookieAttributes(),
          expires: loginDay
        }
      : cookieAttributes()
  );

  function setUserKey({ avatar, username, nickname, roles, permissions }) {
    useUserStoreHook().SET_PASSWORD_CHANGE_REQUIRED(passwordChangeRequired);
    useUserStoreHook().SET_AVATAR(avatar);
    useUserStoreHook().SET_USERNAME(username);
    useUserStoreHook().SET_NICKNAME(nickname);
    useUserStoreHook().SET_ROLES(roles);
    useUserStoreHook().SET_PERMS(permissions);
    const payload = {
      passwordChangeRequired,
      refreshToken,
      expires,
      avatar,
      username,
      nickname,
      roles,
      permissions
    };
    if (isRemembered) {
      storageLocal().setItem(userKey, payload);
      storageSession().removeItem(userKey);
    } else {
      storageSession().setItem(userKey, payload);
      storageLocal().removeItem(userKey);
    }
  }

  if (data.username && data.roles) {
    const { username, roles } = data;
    setUserKey({
      avatar: data?.avatar ?? "",
      username,
      nickname: data?.nickname ?? "",
      roles,
      permissions: data?.permissions ?? []
    });
  } else {
    const cached = getStoredUserInfo();
    const avatar = cached?.avatar ?? "";
    const username = cached?.username ?? "";
    const nickname = cached?.nickname ?? "";
    const roles = cached?.roles ?? [];
    const permissions = cached?.permissions ?? [];
    setUserKey({
      avatar,
      username,
      nickname,
      roles,
      permissions
    });
  }
}

/** 删除`token`以及`user-info`的 sessionStorage / localStorage 信息 */
export function removeToken() {
  Cookies.remove(TokenKey);
  Cookies.remove(multipleTabsKey);
  storageLocal().removeItem(userKey);
  storageSession().removeItem(userKey);
}

/** 格式化token（jwt格式） */
export const formatToken = (token: string): string => {
  return "Bearer " + token;
};

/** 是否有按钮级别的权限（根据登录接口返回的`permissions`字段进行判断）*/
export const hasPerms = (value: string | Array<string>): boolean => {
  if (!value) return false;
  const { permissions } = useUserStoreHook();
  if (!permissions) return false;
  // "*" is the sa-token super-admin wildcard; "*:*:*" kept for pre-migration sessions
  if (permissions.includes("*") || permissions.includes("*:*:*")) return true;
  const isAuths = isString(value)
    ? permissions.includes(value)
    : isIncludeAllChildren(value, permissions);
  return isAuths ? true : false;
};

/** 持有任一权限即可（不传 = 无要求）。静态路由不经后端菜单过滤，用它守住直接输入 URL 的访问 */
export const hasAnyPerm = (perms?: Array<string>): boolean =>
  !perms || perms.some(perm => hasPerms(perm));

/** Keep only the current lifecycle flag alongside existing auth metadata. */
export function updatePasswordChangeRequired(required: boolean) {
  useUserStoreHook().SET_PASSWORD_CHANGE_REQUIRED(required);
  for (const storage of [storageSession(), storageLocal()]) {
    const current = storage.getItem<DataInfo<number>>(userKey);
    if (current)
      storage.setItem(userKey, {
        ...current,
        passwordChangeRequired: required
      });
  }
}
