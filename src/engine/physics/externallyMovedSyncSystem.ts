import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {ColumnSpan} from "../core/entityQueryStream";
import {System} from "../core/system";
import {ExternallyMoved} from "../motion/externallyMoved";
import {PhysicsBody} from "./physicsBody";

const ENTITIES_ONLY = {};

type EntitySpan = ColumnSpan<never>;

export class ExternallyMovedSyncSystem extends System {
    private readonly untagged = this.createEntityQuery([PhysicsBody], [ExternallyMoved]);
    private readonly released = this.createEntityQuery([ExternallyMoved], [PhysicsBody]);
    private bufferOrUndefined: EntityCommandBuffer | undefined;

    protected onCreate(): void {
        this.requireAnyForUpdate(this.untagged);
        this.requireAnyForUpdate(this.released);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
    }

    onUpdate(): void {
        this.bufferOrUndefined = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this.untagged.stream(ENTITIES_ONLY).consumeSpans(this.tag);
        this.released.stream(ENTITIES_ONLY).consumeSpans(this.untag);
    }

    private readonly tag = (span: EntitySpan): void => {
        const buffer = this.bufferOrUndefined!;
        for (let i = span.start; i < span.end; i++) buffer.addComponent(span.entities[i], new ExternallyMoved());
    };

    private readonly untag = (span: EntitySpan): void => {
        const buffer = this.bufferOrUndefined!;
        for (let i = span.start; i < span.end; i++) {
            const entity = span.entities[i];
            if (!buffer.hasPendingWrite(entity, PhysicsBody)) buffer.removeComponent(entity, ExternallyMoved);
        }
    };
}
