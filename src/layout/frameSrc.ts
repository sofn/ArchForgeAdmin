const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

/**
 * Validates `meta.frameSrc` before binding to an `<iframe>`.
 * Allows only `http:` and `https:` URLs (including same-origin relative paths
 * resolved against `window.location.origin`), blocking `javascript:`, `data:`,
 * and malformed URLs.
 */
export function resolveSafeFrameSrc(
  raw?: string | null,
  baseOrigin: string = typeof window !== "undefined"
    ? window.location.origin
    : "http://localhost"
): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return "";
  try {
    const parsed = new URL(trimmed, baseOrigin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    return parsed.href;
  } catch {
    return "";
  }
}
