import type { PublicKey } from "openpgp";

// Loaded on first use: `@sti/core` is also bundled into the website, which never checks signatures.
const loadOpenpgp = () => import("openpgp");

/** A provider's pinned OpenPGP public key, with the fingerprint its metadata lists. */
export interface CsafSigningKey {
  /** 40 hex digits, upper case, as in `public_openpgp_keys`. */
  readonly fingerprint: string;
  /** The ASCII-armored public key. */
  readonly armored: string;
}

/** The largest `.asc` file read: a detached signature is under 1 KB. */
export const MAX_CSAF_SIGNATURE_LENGTH = 16_384;

/**
 * Reads the pinned keys once per Sync. A key whose fingerprint differs from
 * the one written beside it is a mistake in our code, so it throws.
 */
export async function readCsafSigningKeys(keys: readonly CsafSigningKey[]): Promise<PublicKey[]> {
  const { readKey } = await loadOpenpgp();
  return Promise.all(
    keys.map(async ({ fingerprint, armored }) => {
      const key = await readKey({ armoredKey: armored });
      if (key.getFingerprint().toUpperCase() !== fingerprint)
        throw new Error(`The pinned CSAF key is not ${fingerprint}`);
      return key;
    }),
  );
}

/**
 * True when `armoredSignature` is a valid detached OpenPGP signature of the
 * document's exact bytes by one of `keys` (CSAF 2.0, section 7.1.19). A
 * signature that cannot be read, is by another key or does not match is false.
 */
export async function isSignedByProvider(
  bytes: Uint8Array,
  armoredSignature: string,
  keys: readonly PublicKey[],
): Promise<boolean> {
  if (keys.length === 0 || armoredSignature.length > MAX_CSAF_SIGNATURE_LENGTH) return false;
  const { createMessage, readSignature, verify } = await loadOpenpgp();
  try {
    const { signatures } = await verify({
      message: await createMessage({ binary: bytes }),
      signature: await readSignature({ armoredSignature }),
      verificationKeys: [...keys],
    });
    for (const s of signatures) {
      // `verified` rejects for a bad signature or an unknown key.
      if (await s.verified.catch(() => false)) return true;
    }
    return false;
  } catch {
    return false;
  }
}
