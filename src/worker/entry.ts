import type { FromWorker, ToWorker } from "../core/protocol";
import { WorkerCore } from "../core/worker-core";

/** Point d entree du processus de recherche separe : il ne fait que relier les messages au moteur. */
const scope = self as unknown as { postMessage: (m: FromWorker) => void; onmessage: ((e: { data: ToWorker }) => void) | null };
const core = new WorkerCore((m) => scope.postMessage(m));
scope.onmessage = (e) => core.handle(e.data);
