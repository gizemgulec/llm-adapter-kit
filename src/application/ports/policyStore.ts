import type { Policy } from "../../domain/policy.js";

// Where policies come from. The layers above don't know whether that is a file, a database or an
// insurer's API. Asynchronous because a real source would be.
export interface PolicyStore {
  list(): Promise<Policy[]>;
  get(id: string): Promise<Policy | undefined>;
}
