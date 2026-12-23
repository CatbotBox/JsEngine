import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {FollowingPart} from "./lookComponents";
import {PieceLookSystem} from "./pieceLookSystem";

const PART_ROWS = {read: {part: FollowingPart}, write: {position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class FollowingLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([FollowingPart, LocalPosition]);

    protected animate(): void {
        this.parts.stream(PART_ROWS, WITH_ENTITIES).consume(this.follow);
    }

    private readonly follow = ({entity, part, position}: {entity: Entity; part: Readonly<Pick<FollowingPart, "owner">>; position: LocalPosition}): void => {
        const owner = this.world.entityManager.getComponent<LocalPosition>(part.owner, LocalPosition);
        if (owner === undefined) commandBufferOf(this.world).destroyEntity(entity);
        else position.xyz = owner.xyz;
    };
}
