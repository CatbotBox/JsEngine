import {Entity, entityIndexOf, NULL_ENTITY} from "../core";

const INITIAL_CAPACITY_ENTITIES = 64;
const GROWTH_FACTOR = 2;

export class HierarchyLinks {
    private _children = new Uint32Array(INITIAL_CAPACITY_ENTITIES);
    private _parents = new Uint32Array(INITIAL_CAPACITY_ENTITIES);

    public parentOrNull(child: Entity): Entity {
        const index = entityIndexOf(child);
        if (index >= this._children.length || this._children[index] !== child) return NULL_ENTITY;
        return this._parents[index] as Entity;
    }

    public link(child: Entity, parent: Entity): void {
        const index = entityIndexOf(child);
        if (index >= this._children.length) this.grow(index + 1);
        this._children[index] = child;
        this._parents[index] = parent;
    }

    public unlink(child: Entity): void {
        const index = entityIndexOf(child);
        if (index < this._children.length && this._children[index] === child) this._children[index] = NULL_ENTITY;
    }

    private grow(minimumEntities: number): void {
        let capacity = this._children.length * GROWTH_FACTOR;
        while (capacity < minimumEntities) capacity *= GROWTH_FACTOR;
        const children = new Uint32Array(capacity), parents = new Uint32Array(capacity);
        children.set(this._children);
        parents.set(this._parents);
        this._children = children;
        this._parents = parents;
    }
}
