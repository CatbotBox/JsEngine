import {SwarmState} from "../../generated/config";

export function startHitStop(state: SwarmState, durationMs: number): void {
    state.hitStopRemainingMs = Math.max(state.hitStopRemainingMs, durationMs);
}
