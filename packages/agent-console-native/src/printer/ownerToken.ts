/**
 * The owner token for the relay's print gate (printGateApi.ts): it proves
 * that a request comes from the owner's phone, not from an agent.
 *
 * The relay token is in the agents' settings too, so it cannot prove the
 * owner. This phone makes its own token (32 random bytes, as hex), keeps it
 * in the Keychain by relay origin, and enrolls it once with the relay. The
 * relay keeps only its SHA-256. There is no Face ID prompt (the owner's
 * decision, 2026-12-10).
 *
 * The relay enrolls the first phone freely. A second phone needs the first
 * one's token. When the relay does not know this phone's token (its
 * database was reset), the next action enrolls it again.
 *
 * @internal
 */
import { Effect, Option } from "effect";
import { SecretStore } from "../auth/SecretStore";
import { keychain } from "../auth/secretStoreNative";
import { authedFetch, originOf } from "../auth/serverTokens";
import { deviceInfo } from "../deviceName";
import { GATE_NOT_DEPLOYED } from "./printGate";

/** The header that carries the owner token. */
export const OWNER_HEADER = "X-Owner-Token";

/** The Keychain key for the owner token at `origin`. Keychain keys take letters, digits, `.`, `-`, and `_` only. */
const keyOf = (origin: string): string =>
  `agent-console-native.printer.owner-token.${origin.replace(/[^A-Za-z0-9._-]/g, "_")}`;

/** Runs a Keychain step. */
const withKeychain = <A, E>(effect: Effect.Effect<A, E, SecretStore>): Promise<A> =>
  Effect.runPromise(
    effect.pipe(
      Effect.provideService(SecretStore, keychain),
    ),
  );

/** 32 random bytes as hex: 64 characters. */
const newToken = (): string => {
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
};

const keyFor = (relayBase: string): string => keyOf(originOf(relayBase) ?? relayBase);

const readToken = (relayBase: string): Promise<string | undefined> =>
  withKeychain(
    SecretStore.pipe(
      Effect.flatMap((store) =>
        store.available
          ? store.get(keyFor(relayBase))
          : Effect.succeed(Option.none<string>()),
      ),
      Effect.map(Option.getOrUndefined),
    ),
  );

const keepToken = (relayBase: string, token: string): Promise<void> =>
  withKeychain(
    SecretStore.pipe(
      Effect.flatMap((store) => store.set(keyFor(relayBase), token)),
    ),
  );

const dropToken = (relayBase: string): Promise<void> =>
  withKeychain(
    SecretStore.pipe(
      Effect.flatMap((store) => store.remove(keyFor(relayBase))),
    ),
  );

/** The relay's reason from an error reply. */
const reasonOf = async (response: Response): Promise<string> => {
  const body: unknown = await response
    .json()
    .catch(() => undefined);
  return typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
    ? body.error
    : `The relay answered HTTP ${response.status}`;
};

/** Enrolls `token` as this phone's owner token. */
const enroll = async (relayBase: string, token: string): Promise<void> => {
  const response = await authedFetch(
    `${relayBase}/api/print-gate/owner-devices`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: deviceInfo().name,
        token,
      }),
    },
  );
  // A relay from before the gate has no such route.
  if (response.status === 404) throw new Error(GATE_NOT_DEPLOYED);
  if (!response.ok) throw new Error(await reasonOf(response));
};

/**
 * This phone's owner token for the relay: the one in the Keychain, or a new
 * one that the relay enrolls now. The new token is in the Keychain before
 * the relay enrolls it, so a phone never holds an enrolled token it lost.
 */
const ownerToken = async (relayBase: string): Promise<string> => {
  const kept = await readToken(relayBase);
  if (kept !== undefined) return kept;
  const token = newToken();
  await keepToken(relayBase, token);
  try {
    await enroll(relayBase, token);
  } catch (cause) {
    await dropToken(relayBase);
    throw cause;
  }
  return token;
};

/** True when the relay refused the request because it does not know the token. */
const unknownToken = async (response: Response): Promise<boolean> =>
  response.status === 403 && (await reasonOf(response.clone())).startsWith("The owner token is not known");

/**
 * Sends a request as the owner: `send` gets the header with this phone's
 * token. When the relay does not know the token, the phone enrolls it once
 * and sends the request again.
 */
export const withOwnerToken = async (
  relayBase: string,
  send: (headers: Record<string, string>) => Promise<Response>,
): Promise<Response> => {
  const token = await ownerToken(relayBase);
  const first = await send({ [OWNER_HEADER]: token });
  if (!(await unknownToken(first))) return first;
  await enroll(relayBase, token);
  return send({ [OWNER_HEADER]: token });
};
