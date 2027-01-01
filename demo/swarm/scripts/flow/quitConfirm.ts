import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {SwarmPhase} from "../../generated/resources";

const DISARMED_MS = 0;

export class SwarmQuitConfirm extends Resource {
    public remainingMs = DISARMED_MS;
}

export function quitConfirmArmed(world: World): boolean {
    return (world.resources.tryGet(SwarmQuitConfirm)?.remainingMs ?? DISARMED_MS) > DISARMED_MS;
}

export function quitsWithConfirm(phase: SwarmPhase): boolean {
    return phase === SwarmPhase.Title || phase === SwarmPhase.GameOver;
}

export function disarmQuitConfirm(confirm: SwarmQuitConfirm): void {
    confirm.remainingMs = DISARMED_MS;
}

export function countDownQuitConfirm(confirm: SwarmQuitConfirm, elapsedMs: number): void {
    confirm.remainingMs = Math.max(DISARMED_MS, confirm.remainingMs - elapsedMs);
}
