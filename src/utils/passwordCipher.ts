/**
 * Encrypts the login password for server-admin: RSA-OAEP with SHA-256 (WebCrypto), using the public key from
 * `GET /admin/auth/getConfig` (`rsaPublicKey`).
 *
 * Without a key, or outside a secure context (plain HTTP on a non-localhost host has no `crypto.subtle`), the
 * password is returned as typed — only non-prod servers accept that; prod requires HTTPS anyway.
 */
export async function encryptPassword(
  password: string,
  publicKey?: string | null
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!publicKey || !subtle) {
    return password;
  }
  const der = Uint8Array.from(atob(publicKey), c => c.charCodeAt(0));
  const key = await subtle.importKey(
    "spki",
    der,
    { name: "RSA-OAEP", hash: "SHA-256" },
    false,
    ["encrypt"]
  );
  const cipher = new Uint8Array(
    await subtle.encrypt(
      { name: "RSA-OAEP" },
      key,
      new TextEncoder().encode(password)
    )
  );
  return btoa(String.fromCharCode(...cipher));
}
