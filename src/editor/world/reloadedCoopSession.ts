import type {World} from "../../engine/core";
import {CoopSession, coopSessionOf, CoopStage} from "../../engine/coop/coopSession";
import {coopSettingsOf} from "../../engine/coop/coopSettings";

export const RELOAD_ENDED_SESSION_TEXT = "The editor reloaded the game's code, which ended the session.";

export function inCoopSession(world: World): boolean {
    return world.resources.tryGet(CoopSession)?.stage === CoopStage.Connected;
}

export function endReloadedCoopSession(world: World): void {
    const session = coopSessionOf(world);
    session.notice = {heading: coopSettingsOf(world).disconnectedHeading, message: RELOAD_ENDED_SESSION_TEXT};
    session.ended = true;
}
