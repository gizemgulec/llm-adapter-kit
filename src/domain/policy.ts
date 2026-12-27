export interface Policy {
  // Also the id answers cite, so it needs a hyphen (see displayAnswer in the mobile app).
  id: string;
  title: string;
  // What the policy says, one fact per line, as the model reads it.
  lines: string[];
}
