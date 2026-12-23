import {Component} from "./component";
import type {ComponentCtor} from "./component";
import type {Entity} from "./entity";
import {EntityQuery} from "./entityQuery";
import type {EntityFilterOptions} from "./entityStreamOptions";
import type {World} from "./world";

type Types = readonly ComponentCtor<Component>[];

export const ENABLED = true;
export const DISABLED = false;
export const STEP_MS = 16;

export class Position extends Component {
    constructor(public x = 0, public y = 0) {
        super();
    }
}

export class Velocity extends Component {
    constructor(public dx = 0, public dy = 0) {
        super();
    }
}

export class Tag extends Component {
}

export function rowsChangedSince(world: World, stamp: number, include: Types, exclude: Types = [], options: EntityFilterOptions = {}): Entity[] {
    const changed: Entity[] = [];
    new EntityQuery(world, include, exclude)
        .stream({read: {watched: include[0]}}, {...options, includeEntity: true, filterLastUpdated: stamp})
        .forEach(({entity}) => changed.push(entity));
    return changed;
}
