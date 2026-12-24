import {EntityQuery, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PrefabInstance} from "@jsengine/engine/scene";
import type {PrefabInstanceEntity} from "@jsengine/engine/scene";
import {liveNameText} from "../text/exampleMarker";
import type {LiveName} from "../text/exampleMarker";

const PATH_SEPARATOR = "/";
const FIELD_SEPARATOR = ".";
const ROOT_PATH = "";
const OWN_PLACE_OF_ROOT = ["LocalPosition", "LocalRotation"];
const EVERY_INSTANCE = {includeEntity: true as const, includeDisabled: true};

interface ReadInstance {
    readonly overrides: readonly string[];
    readonly entities: readonly Readonly<PrefabInstanceEntity>[];
}

export class OwnOverrides {
    private readonly _instances: EntityQuery<[typeof PrefabInstance]>;
    private readonly _overriddenOn = new Map<Entity, Set<string>>();
    private _readAt: number | undefined;

    public constructor(private readonly world: World) {
        this._instances = new EntityQuery(world, [PrefabInstance]);
    }

    public refresh(): void {
        const {_readAt: readAt} = this;
        if (readAt !== undefined && !this.hasChangedSince(readAt)) return;
        this._readAt = this.world.changeStamps.advance();
        this._overriddenOn.clear();
        this._instances.stream({read: {instance: PrefabInstance}}, EVERY_INSTANCE).consume(({entity, instance}) => this.read(entity, instance));
    }

    public has(entity: Entity, name: LiveName): boolean {
        const overridden = this._overriddenOn.get(entity), wanted = liveNameText(name);
        return overridden !== undefined && [...overridden].some(path => wanted === path || wanted.startsWith(path + FIELD_SEPARATOR));
    }

    private hasChangedSince(stamp: number): boolean {
        let hasChanged = false;
        this._instances.stream({read: {instance: PrefabInstance}}, {...EVERY_INSTANCE, filterLastUpdated: stamp}).consume(() => {
            hasChanged = true;
        });
        return hasChanged;
    }

    private read(root: Entity, {overrides, entities}: ReadInstance): void {
        const entityAt = new Map([...entities.map(({entity, id}) => [String(id), entity] as const), [ROOT_PATH, root] as const]);
        for (const component of OWN_PLACE_OF_ROOT) this.add(root, component);
        for (const path of overrides) {
            const nameStart = path.indexOf(PATH_SEPARATOR), entity = entityAt.get(path.slice(0, nameStart)) ?? NULL_ENTITY;
            if (entity !== NULL_ENTITY) this.add(entity, path.slice(nameStart + PATH_SEPARATOR.length));
        }
    }

    private add(entity: Entity, path: string): void {
        const known = this._overriddenOn.get(entity);
        if (known === undefined) this._overriddenOn.set(entity, new Set([path]));
        else known.add(path);
    }
}
