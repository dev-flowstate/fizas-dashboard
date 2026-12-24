/**
 * Stretches the password in the browser (PBKDF2-SHA256, 600,000 rounds) so the password itself never leaves the device.
 * The server salts and hashes this result again before storing it (worker/auth.ts).
 */
export async function deriveKey(email: string, password: string): Promise<string> {
  const encode = (s: string) => new TextEncoder().encode(s);
  const material = await crypto.subtle.importKey("raw", encode(password), "PBKDF2", false, ["deriveBits"]);
  const salt = encode(`fizas-dashboard:${email.trim().toLowerCase()}`);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 }, material, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
