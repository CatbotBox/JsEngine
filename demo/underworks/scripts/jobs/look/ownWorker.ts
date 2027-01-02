import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, EntityQuery, World} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf} from "@jsengine/engine/network";
import type {Worker} from "../jobComponents";

export type OwnedWorkers = EntityQuery<(typeof Worker | typeof GhostOwner)[], []>;

const OWNER_ROWS = {read: {owner: GhostOwner}};
const WITH_ENTITIES = {includeEntity: true} as const;

export function ownWorkerIn(world: World, workers: OwnedWorkers): Entity {
    const localOwner = localGhostOwnerOf(world);
    let own = NULL_ENTITY;
    workers.stream(OWNER_ROWS, WITH_ENTITIES).consume(({entity, owner}) => {
        if (owner.connectionId === localOwner) own = entity;
    });
    return own;
}
