import { describe, expect, it } from "vitest";
import { isTokenFree } from "./tokenFree";

describe("isTokenFree", () => {
  /**
   * The login page loads its config (incl. the RSA public key) and the captcha before anyone is logged in. With a
   * stale token in storage these requests waited for a token refresh that failed, so the page never got the key and
   * sent the password unencrypted — rejected by a prod server.
   */
  it("treats the public login endpoints as token-free", () => {
    expect(isTokenFree("/admin/auth/getConfig")).toBe(true);
    expect(isTokenFree("/admin/auth/captchaImage")).toBe(true);
    expect(isTokenFree("/admin/auth/login")).toBe(true);
    expect(isTokenFree("/admin/auth/refresh-token")).toBe(true);
  });

  it("does not exempt anything else", () => {
    expect(isTokenFree("/admin/user")).toBe(false);
    expect(isTokenFree("/admin/auth/getLoginUserInfo")).toBe(false);
    expect(isTokenFree("/admin/audit/login")).toBe(false);
    expect(isTokenFree("/custom/refresh-token")).toBe(false);
    expect(isTokenFree(undefined)).toBe(false);
  });
});

it("allows only the exact TOTP verification path", () => {
  expect(isTokenFree("/admin/auth/totp/verify")).toBe(true);
  expect(isTokenFree("/prefix/admin/auth/totp/verify")).toBe(false);
  expect(isTokenFree("/admin/auth/totp/verify/other")).toBe(false);
  expect(isTokenFree("/admin/user/totp/setup")).toBe(false);
});
