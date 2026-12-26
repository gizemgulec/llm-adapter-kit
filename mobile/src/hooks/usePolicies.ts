import { useCallback, useEffect, useState } from "react";
import { fetchPolicies } from "../api/fetchPolicies";
import type { PolicySummary } from "../types";

// The policies the user can choose from, loaded when the app opens.
export function usePolicies() {
  const [policies, setPolicies] = useState<PolicySummary[]>([]);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setPolicies(await fetchPolicies());
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return { policies, failed, reload: load };
}
