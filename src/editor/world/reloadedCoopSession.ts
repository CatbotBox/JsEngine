import {commandBufferOf, EntityQuery} from "../../engine/core";
import type {World} from "../../engine/core";
import {CoopSession, coopSessionOf, CoopStage} from "../../engine/coop/coopSession";
import {coopSettingsOf} from "../../engine/coop/coopSettings";
import {Ghost} from "../../engine/network/ghost";
import {destroyWithDescendants} from "../../engine/translation/hierarchy";

const ENTITIES_INCLUDING_DISABLED = {includeEntity: true, includeDisabled: true} as const;

export const RELOAD_ENDED_SESSION_TEXT = "The editor reloaded the game's code, which ended the session.";

export function inCoopSession(world: World): boolean {
    return world.resources.tryGet(CoopSession)?.stage === CoopStage.Connected;
}

function destroyGhosts(world: World): void {
    const buffer = commandBufferOf(world);
    new EntityQuery(world, [Ghost]).stream({}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => destroyWithDescendants(world, buffer, entity));
}

export function endReloadedCoopSession(world: World): void {
    destroyGhosts(world);
    const session = coopSessionOf(world);
    session.notice = {heading: coopSettingsOf(world).disconnectedHeading, message: RELOAD_ENDED_SESSION_TEXT};
    session.ended = true;
}
