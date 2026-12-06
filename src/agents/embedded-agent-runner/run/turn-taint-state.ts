import { hasNetworkChildResult } from "../../../sessions/session-controller.child-result.js";
import type { ReplyOperation } from "../../../sessions/session-controller.contracts.js";
import type { ToolOutcomeObservation } from "../../tool-outcome-observation.js";

/** Sticky current-turn taint shared by retries and runtime-specific tool owners. */
export function createAgentTurnTaintState(initiallyTainted = false, operation?: ReplyOperation) {
  let tainted = initiallyTainted;
  return {
    observe(observation: ToolOutcomeObservation): void {
      if (!observation.presentationOnly && observation.resultContentSource === "network") {
        tainted = true;
      }
    },
    isTainted: () => (tainted ||= hasNetworkChildResult(operation)),
  };
}
