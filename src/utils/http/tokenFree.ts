/** 请求白名单：不需要`token`的接口（也防止`token`过期后再请求造成的死循环）。 */
const TOKEN_FREE_URLS = [
  "/admin/auth/refresh-token",
  "/admin/auth/login",
  // public: the login page needs them before anyone is logged in (incl. the RSA public key in getConfig)
  "/admin/auth/getConfig",
  "/admin/auth/captchaImage",
  "/refresh-token",
  "/login"
];

export function isTokenFree(url?: string): boolean {
  return !!url && TOKEN_FREE_URLS.some(free => url.endsWith(free));
}
