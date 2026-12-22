import Axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type CustomParamsSerializer
} from "axios";
import type {
  PureHttpError,
  RequestMethods,
  PureHttpResponse,
  PureHttpRequestConfig
} from "./types.d";
import { stringify } from "qs";
import { message } from "@/utils/message";
import { $t, transformI18n, i18n } from "@/plugins/i18n";
import { getToken, formatToken, type DataInfo } from "@/utils/auth";
import { isTokenFree } from "./tokenFree";
import { useUserStoreHook } from "@/store/modules/user";

/** 上传、下载、导入、导出等耗时请求的超时时间（2 分钟） */
export const LONG_REQUEST_TIMEOUT = 120_000;

// 相关配置请参考：www.axios-js.com/zh-cn/docs/#axios-request-config-1
const defaultConfig: AxiosRequestConfig = {
  // API基础路径，通过vite proxy代理到后端
  baseURL: "/api",
  // 请求超时时间
  timeout: 10000,
  headers: {
    Accept: "application/json, text/plain, */*",
    "Content-Type": "application/json",
    "X-Requested-With": "XMLHttpRequest"
  },
  // 数组格式参数序列化（https://github.com/axios/axios/issues/5142）
  paramsSerializer: {
    serialize: stringify as unknown as CustomParamsSerializer
  }
};

let lastErrorToast = { text: "", at: 0 };

function toastHttpError(error: PureHttpError) {
  const data = error.response?.data as Record<string, unknown> | undefined;
  const text =
    (data && typeof data === "object"
      ? ((data.detail ?? data.message) as string | undefined)
      : undefined) ??
    error.message ??
    "请求失败";
  const now = Date.now();
  if (text === lastErrorToast.text && now - lastErrorToast.at < 1000) return;
  lastErrorToast = { text, at: now };
  message(text, { type: "error" });
}

export function isAccessTokenExpired(
  data: DataInfo<number> | null | undefined
): boolean {
  if (!data || !data.accessToken) return true;
  const expiresAt = Number(data.expires);
  return !Number.isFinite(expiresAt) || expiresAt - Date.now() <= 0;
}

class PureHttp {
  constructor() {
    this.httpInterceptorsRequest();
    this.httpInterceptorsResponse();
  }

  /** 单飞刷新 Promise，避免并发刷新与异常抛错导致的永久死锁 */
  private static refreshPromise: Promise<string> | null = null;

  /** 初始化配置对象 */
  private static initConfig: PureHttpRequestConfig = {};

  /** 保存当前`Axios`实例对象 */
  private static axiosInstance: AxiosInstance = Axios.create(defaultConfig);

  /** 刷新`token`（同一时刻仅允许一次刷新；失败则清理会话） */
  public static refreshAccessToken(): Promise<string> {
    if (PureHttp.refreshPromise !== null) {
      return PureHttp.refreshPromise;
    }
    const data = getToken();
    if (!data?.refreshToken) {
      void useUserStoreHook().logOut({ remote: false });
      return Promise.reject(new Error("Missing refresh token"));
    }
    const pending = Promise.resolve()
      .then(() =>
        useUserStoreHook().handRefreshToken({
          refreshToken: data.refreshToken
        })
      )
      .then(res => {
        const nextToken = res?.data?.accessToken;
        if (!nextToken) {
          throw new Error("Empty refreshed access token");
        }
        return nextToken;
      })
      .catch(error => {
        void useUserStoreHook().logOut({ remote: false });
        message(transformI18n($t("login.pureLoginExpired")), {
          type: "warning"
        });
        throw error;
      })
      .finally(() => {
        PureHttp.refreshPromise = null;
      });
    PureHttp.refreshPromise = pending;
    return pending;
  }

  /** 请求拦截 */
  private httpInterceptorsRequest(): void {
    PureHttp.axiosInstance.interceptors.request.use(
      async (config: PureHttpRequestConfig): Promise<any> => {
        // 同步当前语言到后端（不修改调用方传入的 params 对象）
        const locale = i18n.global.locale as any;
        const lang = typeof locale === "string" ? locale : locale.value;
        config.params = { ...(config.params ?? {}), lang };

        // 优先判断post/get等方法是否传入回调，否则执行初始化设置等回调
        if (typeof config.beforeRequestCallback === "function") {
          config.beforeRequestCallback(config);
          return config;
        }
        if (PureHttp.initConfig.beforeRequestCallback) {
          PureHttp.initConfig.beforeRequestCallback(config);
          return config;
        }
        if (isTokenFree(config.url)) {
          return config;
        }
        const data = getToken();
        if (!data) {
          return config;
        }
        if (isAccessTokenExpired(data)) {
          if (!data.refreshToken) {
            return config;
          }
          const nextToken = await PureHttp.refreshAccessToken();
          config.headers = config.headers ?? {};
          config.headers["Authorization"] = formatToken(nextToken);
          return config;
        }
        config.headers = config.headers ?? {};
        config.headers["Authorization"] = formatToken(data.accessToken);
        return config;
      },
      error => {
        return Promise.reject(error);
      }
    );
  }

  /** 响应拦截 */
  private httpInterceptorsResponse(): void {
    const instance = PureHttp.axiosInstance;
    instance.interceptors.response.use(
      (response: PureHttpResponse) => {
        const $config = response.config;
        // 优先判断post/get等方法是否传入回调，否则执行初始化设置等回调
        if (typeof $config.beforeResponseCallback === "function") {
          $config.beforeResponseCallback(response);
          return response.data;
        }
        if (PureHttp.initConfig.beforeResponseCallback) {
          PureHttp.initConfig.beforeResponseCallback(response);
          return response.data;
        }
        return response.data;
      },
      (error: PureHttpError) => {
        const $error = error;
        $error.isCancelRequest = Axios.isCancel($error);
        const config = error.config as PureHttpRequestConfig | undefined;

        if (
          !$error.isCancelRequest &&
          error.response?.status === 401 &&
          config &&
          !isTokenFree(config.url)
        ) {
          if (!config._retried && getToken()?.refreshToken) {
            config._retried = true;
            return PureHttp.refreshAccessToken()
              .then(nextToken => {
                config.headers = config.headers ?? {};
                config.headers["Authorization"] = formatToken(nextToken);
                return PureHttp.axiosInstance.request(config);
              })
              .catch(() => {
                throw $error;
              });
          }
          if (config._retried) {
            void useUserStoreHook().logOut({ remote: false });
          }
        }

        const silent = config?.silentError;
        if (!$error.isCancelRequest && !silent) {
          toastHttpError($error);
        }
        // 所有的响应异常 区分来源为取消请求/非取消请求
        return Promise.reject($error);
      }
    );
  }

  /** 通用请求工具函数 */
  public request<T>(
    method: RequestMethods,
    url: string,
    param?: AxiosRequestConfig,
    axiosConfig?: PureHttpRequestConfig
  ): Promise<T> {
    const config = {
      method,
      url,
      ...param,
      ...axiosConfig
    } as PureHttpRequestConfig;

    // 单独处理自定义请求/响应回调
    return new Promise((resolve, reject) => {
      PureHttp.axiosInstance
        .request(config)
        .then((response: undefined) => {
          resolve(response);
        })
        .catch(error => {
          reject(error);
        });
    });
  }

  /** 单独抽离的`post`工具函数 */
  public post<T, P>(
    url: string,
    params?: AxiosRequestConfig<P>,
    config?: PureHttpRequestConfig
  ): Promise<T> {
    return this.request<T>("post", url, params, config);
  }

  /** 单独抽离的`get`工具函数 */
  public get<T, P>(
    url: string,
    params?: AxiosRequestConfig<P>,
    config?: PureHttpRequestConfig
  ): Promise<T> {
    return this.request<T>("get", url, params, config);
  }
}

export const refreshAccessToken = () => PureHttp.refreshAccessToken();

export const http = new PureHttp();
