import {commandBufferOf, Component, EntityQuery, getEntityCreationOrder, NULL_ENTITY, Resource, Unchanged} from "../core";
import type {Entity, World} from "../core";
import type {WorldSource} from "../core/worldSource";
import {destroyWithDescendants} from "../translation/hierarchy";
import type {PrefabAsset} from "./prefabAsset";
import {PrefabSpawner} from "./prefabSpawner";
import type {SpawnedPrefab} from "./prefabTemplate";

const NO_NAME = "";
const NO_ENTITIES: readonly Entity[] = [];
const WITH_DISABLED_ENTITIES = {includeEntity: true, includeDisabled: true} as const;

export class NamedPiece extends Component {
    public name = NO_NAME;
    public isHeld = false;
}

class NamedPieces extends Resource {
    public query: EntityQuery<[typeof NamedPiece]> | undefined;
}

const PIECE_ROWS = {write: {piece: NamedPiece}};

function namedPiecesOf(world: World): EntityQuery<[typeof NamedPiece]> {
    const holder = world.resources.getOrCreate(NamedPieces);
    return holder.query ??= new EntityQuery(world, [NamedPiece]);
}

export function spawnNamedPiece(world: World, prefab: PrefabAsset, name: string): SpawnedPrefab {
    const buffer = commandBufferOf(world), spawned = world.resources.get(PrefabSpawner).spawn(buffer, prefab);
    buffer.addComponent(spawned.root, Object.assign(new NamedPiece(), {name, isHeld: true}));
    return spawned;
}

export function takeNamedPiece(world: World, name: string): Entity {
    let taken = NULL_ENTITY;
    namedPiecesOf(world).stream(PIECE_ROWS, WITH_DISABLED_ENTITIES).consume(({entity, piece}) => {
        if (taken !== NULL_ENTITY || piece.isHeld || piece.name !== name) return Unchanged;
        taken = entity;
        piece.isHeld = true;
        return undefined;
    });
    return taken;
}

export function destroySpawned(world: World, root: Entity, entities: readonly Entity[]): void {
    const buffer = commandBufferOf(world);
    if (world.entityManager.exists(root)) destroyWithDescendants(world, buffer, root);
    else for (const entity of entities) if (getEntityCreationOrder(entity) !== undefined) buffer.destroyEntity(entity);
}

export class SpawnedPiece {
    private _root: Entity = NULL_ENTITY;
    private _entities: readonly Entity[] = NO_ENTITIES;

    public constructor(private readonly _source: WorldSource, private readonly _name: string) {
    }

    public get exists(): boolean {
        return this._source.world.entityManager.exists(this.entity);
    }

    public get entity(): Entity {
        if (this._root === NULL_ENTITY || getEntityCreationOrder(this._root) === undefined) this._root = takeNamedPiece(this._source.world, this._name);
        return this._root;
    }

    public spawn(prefab: PrefabAsset): SpawnedPrefab {
        const spawned = spawnNamedPiece(this._source.world, prefab, this._name);
        this._root = spawned.root;
        this._entities = spawned.entities;
        return spawned;
    }

    public show(shown: boolean): void {
        const world = this._source.world, piece = this.entity;
        if (world.entityManager.exists(piece) && world.entityManager.isEnabled(piece) !== shown) commandBufferOf(world).setEnabledState(piece, shown);
    }

    public destroy(): void {
        const root = this.entity;
        if (root !== NULL_ENTITY) destroySpawned(this._source.world, root, this._entities);
        this._root = NULL_ENTITY;
        this._entities = NO_ENTITIES;
    }
}
