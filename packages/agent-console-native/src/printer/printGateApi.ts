/**
 * The relay's print gate (saturn-uploader `src/PrintGate.ts`): no print
 * starts without the owner.
 *
 * The relay refuses every print start unless the owner approved the file's
 * bytes after the most recent print started, and marked the plate empty
 * after that print ended. The owner sets both from this app, with the owner
 * token (ownerToken.ts). Agents can read the states and never set them.
 *
 * | Route | Who |
 * |---|---|
 * | `GET /api/print-gate` | Anyone with the relay token: the plate, the last print, the approvals |
 * | `POST /api/print-gate/approvals` `{ path }` | The owner |
 * | `DELETE /api/print-gate/approvals/:id` | The owner |
 * | `POST /api/print-gate/plate` `{ kind }` | The owner |
 * | `POST /api/files/print?path=…` with `X-Owner-Token` | The owner's Print tap: it is the approval |
 *
 * @internal
 */
import { Option, Schema } from "effect";
import { authedFetch } from "../auth/serverTokens";
import { withOwnerToken } from "./ownerToken";
import { GateView, type PlateKind } from "./printGate";
import { loadCatalog, type CatalogRoute } from "./resinApi";

/** The gate's state, for `useCatalog`: the printer page asks for it every few seconds. */
export const printGateRoute: CatalogRoute<GateView> = {
  path: "/api/print-gate",
  schema: GateView,
};

/** Asks the relay for the gate's state now, so every page shows a change at once. */
export const refreshGate = (relayBase: string): void =>
  loadCatalog(
    relayBase,
    printGateRoute,
  );

const ErrorBody = Schema.Struct({
  error: Schema.String,
});

/** The relay's reason from an error reply, or the HTTP status. */
const reasonOf = async (response: Response): Promise<string> => {
  const body: unknown = await response
    .json()
    .catch(() => undefined);
  return Option.match(
    Schema.decodeUnknownOption(ErrorBody)(body),
    {
      onNone: () => `The relay answered HTTP ${response.status}`,
      onSome: (decoded) => decoded.error,
    },
  );
};

/** Throws the relay's reason when `response` is not a success. */
const expectOk = async (response: Response): Promise<void> => {
  if (!response.ok) throw new Error(await reasonOf(response));
};

/** The gate's state now, or undefined when the relay has no print gate (an older relay). */
export const fetchGate = async (relayBase: string): Promise<GateView | undefined> => {
  const response = await authedFetch(
    `${relayBase}/api/print-gate`,
    { cache: "no-store" },
  );
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(await reasonOf(response));
  return Schema.decodeUnknownPromise(GateView)(await response.json());
};

/** Marks the plate empty, or the printer ready after a failed print. */
export const markPlate = async (relayBase: string, kind: PlateKind): Promise<void> => {
  await withOwnerToken(
    relayBase,
    (headers) =>
      authedFetch(
        `${relayBase}/api/print-gate/plate`,
        {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({ kind }),
        },
      ),
  ).then(expectOk);
  refreshGate(relayBase);
};

/** Approves the bytes of a printer or library file for print. */
export const approveFile = async (relayBase: string, path: string): Promise<void> => {
  await withOwnerToken(
    relayBase,
    (headers) =>
      authedFetch(
        `${relayBase}/api/print-gate/approvals`,
        {
          method: "POST",
          headers: { ...headers, "content-type": "application/json" },
          body: JSON.stringify({ path }),
        },
      ),
  ).then(expectOk);
  refreshGate(relayBase);
};

/** Withdraws an approval. */
export const withdrawApproval = async (relayBase: string, id: number): Promise<void> => {
  await withOwnerToken(
    relayBase,
    (headers) =>
      authedFetch(
        `${relayBase}/api/print-gate/approvals/${id}`,
        {
          method: "DELETE",
          headers,
        },
      ),
  ).then(expectOk);
  refreshGate(relayBase);
};

/** The owner's own Print tap: the relay keeps it as the approval, then asks the gate. */
export const printAsOwner = async (relayBase: string, path: string): Promise<void> => {
  await withOwnerToken(
    relayBase,
    (headers) =>
      authedFetch(
        `${relayBase}/api/files/print?path=${encodeURIComponent(path)}`,
        {
          method: "POST",
          headers,
        },
      ),
  ).then(expectOk);
  refreshGate(relayBase);
};
