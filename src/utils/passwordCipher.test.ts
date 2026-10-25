import { describe, expect, it } from "vitest";
import { encryptPassword } from "./passwordCipher";

const subtle = globalThis.crypto.subtle;

async function keyPair() {
  const pair = await subtle.generateKey(
    {
      name: "RSA-OAEP",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256"
    },
    true,
    ["encrypt", "decrypt"]
  );
  const spki = new Uint8Array(await subtle.exportKey("spki", pair.publicKey));
  return {
    publicKey: btoa(String.fromCharCode(...spki)),
    privateKey: pair.privateKey
  };
}

describe("encryptPassword", () => {
  it("encrypts with RSA-OAEP / SHA-256 for the server's public key", async () => {
    const { publicKey, privateKey } = await keyPair();

    const cipher = await encryptPassword("admin123", publicKey);

    expect(cipher).not.toBe("admin123");
    const bytes = Uint8Array.from(atob(cipher), c => c.charCodeAt(0));
    const plain = await subtle.decrypt({ name: "RSA-OAEP" }, privateKey, bytes);
    expect(new TextDecoder().decode(plain)).toBe("admin123");
  });

  it("sends the password as typed when the server offers no key", async () => {
    expect(await encryptPassword("admin123", null)).toBe("admin123");
    expect(await encryptPassword("admin123", undefined)).toBe("admin123");
  });
});
