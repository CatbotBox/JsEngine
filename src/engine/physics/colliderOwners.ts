import {ENTITY_INDEX_MASK} from "../core/entity";
import type {Entity} from "../core/entity";
import {Resource} from "../core/resource";

const INITIAL_CAPACITY = 1024;
const GROWTH_FACTOR = 2;

function grown(from: Uint32Array, length: number): Uint32Array {
    const to = new Uint32Array(length);
    to.set(from);
    return to;
}

export class ColliderOwners extends Resource {
    private colliders: Uint32Array = new Uint32Array(INITIAL_CAPACITY);
    private owners: Uint32Array = new Uint32Array(INITIAL_CAPACITY);

    public setOwner(collider: Entity, owner: Entity): void {
        const index = collider & ENTITY_INDEX_MASK;
        if (index >= this.colliders.length) this.grow(index + 1);
        this.colliders[index] = collider;
        this.owners[index] = owner;
    }

    public ownerOf(collider: Entity): Entity {
        const index = collider & ENTITY_INDEX_MASK;
        return index < this.colliders.length && this.colliders[index] === collider ? this.owners[index] as Entity : collider;
    }

    private grow(minLength: number): void {
        const length = Math.max(minLength, this.colliders.length * GROWTH_FACTOR);
        this.colliders = grown(this.colliders, length);
        this.owners = grown(this.owners, length);
    }
}
