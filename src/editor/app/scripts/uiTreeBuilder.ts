import {commandBufferOf} from "@jsengine/engine/core";
import type {Component, Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {Children, Parent} from "@jsengine/engine/translation";

export class UiTreeBuilder {
    protected readonly buffer: EntityCommandBuffer;
    private readonly _children = new Map<Entity, Entity[]>();
    private readonly _named = new Map<string, Entity>();
    private readonly _parents = new Map<Entity, Entity>();

    public constructor(world: World, protected readonly name: string) {
        this.buffer = commandBufferOf(world);
    }

    public add(parent: Entity, name: string, components: readonly Component[]): Entity {
        const fullName = `${this.name}.${name}`;
        const entity = this.buffer.createEntity(fullName, [new Parent(parent), ...components]);
        this._named.set(fullName, entity);
        this._parents.set(entity, parent);
        const siblings = this._children.get(parent);
        if (siblings === undefined) this._children.set(parent, [entity]);
        else siblings.push(entity);
        return entity;
    }

    public entityNamed(fullName: string): Entity | undefined {
        return this._named.get(fullName);
    }

    public parentOf(entity: Entity): Entity {
        const parent = this._parents.get(entity);
        if (parent === undefined) throw new Error(`UiTreeBuilder: ${this.name} added no entity ${entity}`);
        return parent;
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
