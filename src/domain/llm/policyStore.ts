// src/domain/llm/policyStore.ts

export interface Policy {
  // Also the id answers cite, so it needs a hyphen (see displayAnswer in the mobile app).
  id: string;
  title: string;
  // What the policy says, one fact per line, as the model reads it.
  lines: string[];
}

// Where policies come from. The layers above don't know whether that is a file, a database or an
// insurer's API. Asynchronous because a real source would be.
export interface PolicyStore {
  list(): Promise<Policy[]>;
  get(id: string): Promise<Policy | undefined>;
}
