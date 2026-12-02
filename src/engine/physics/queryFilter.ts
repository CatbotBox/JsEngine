import type {Entity} from "../core/entity";
import {NO_SOURCE_COLUMN} from "../core/entityArchetype";
import type {EntityArchetype} from "../core/entityArchetype";
import {getOwner} from "../core/ownership";
import type {World} from "../core/world";
import {toTokens} from "../util/tokenUtils";
import type {AnyCT, TokenOrCtor} from "../util/tokenUtils";

export class QueryFilter {
    public readonly isEmpty: boolean;
    private readonly required: readonly AnyCT[];
    private readonly excluded: readonly AnyCT[];
    private lastArchetype: EntityArchetype<AnyCT> | undefined;
    private lastArchetypePasses = false;

    public constructor(requiredOrNothing?: readonly TokenOrCtor[], excludedOrNothing?: readonly TokenOrCtor[]) {
        this.required = toTokens(requiredOrNothing);
        this.excluded = toTokens(excludedOrNothing);
        this.isEmpty = this.required.length + this.excluded.length === 0;
    }

    public passes(world: World, entity: Entity): boolean {
        if (this.isEmpty) return true;
        const archetype = getOwner(world, entity);
        if (archetype === undefined) return false;
        if (archetype !== this.lastArchetype) {
            this.lastArchetype = archetype;
            this.lastArchetypePasses = this.archetypePasses(archetype);
        }
        return this.lastArchetypePasses;
    }

    private archetypePasses(archetype: EntityArchetype<AnyCT>): boolean {
        const required = this.required, excluded = this.excluded;
        for (let i = 0; i < required.length; i++) if (archetype.columnIndexOf(required[i]) === NO_SOURCE_COLUMN) return false;
        for (let i = 0; i < excluded.length; i++) if (archetype.columnIndexOf(excluded[i]) !== NO_SOURCE_COLUMN) return false;
        return true;
    }
}
