import {commandBufferOf} from "@jsengine/engine/core";
import type {Component, Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Children, Parent} from "@jsengine/engine/translation";

export class UiTreeBuilder {
    protected readonly buffer: EntityCommandBuffer;
    private readonly _children = new Map<Entity, Entity[]>();

    public constructor(world: World, protected readonly name: string) {
        this.buffer = commandBufferOf(world);
    }

    public add(parent: Entity, name: string, components: readonly Component[]): Entity {
        const entity = this.buffer.createEntity(`${this.name}.${name}`, [new Parent(parent), ...components]);
        const siblings = this._children.get(parent);
        if (siblings === undefined) this._children.set(parent, [entity]);
        else siblings.push(entity);
        return entity;
    }

    public childrenOf(parent: Entity): readonly Entity[] {
        return this._children.get(parent) ?? [];
    }

    public finish(): void {
        for (const [parent, children] of this._children) this.buffer.addComponents(parent, [new Children(...children)]);
    }

    public finishReplacingChildrenOf(existingParent: Entity): void {
        this.finish();
        this.buffer.setComponent(existingParent, new Children(...this.childrenOf(existingParent)));
    }
}
