import {World} from "./world";
import {Entity} from "./entity";
import type {ComponentCtor} from "./component";
import {Component, ComponentType} from "./component";
import {persistentTrackComponent} from "./trackedComponent";
import type {EntityArchetype, RemovedRows} from "./entityArchetype";
import {AnyCT, TokenOrCtor, TokensOfList} from "../util/tokenUtils";
import {EntityQuery} from "./entityQuery";
import {EntityWriteOptions} from "./entityWriteOptions";
import {allocEntityHandle, freeEntityHandle, getEntityName, getOwner, requireOwner, setEntityName, setOwner} from "./ownership";
import {EntityReadOptions} from "./entityReadOptions";

const PLACE_ENABLED = true;
const NO_HOOKS_RUNNING = 0;
const NO_DEFERRALS = 0;
const NO_HOOKED_COMPONENTS: readonly Component[] = [];

class DeferredAddedHooks {
    public readonly types: AnyCT[] = [];
    public readonly entities: Entity[] = [];
    public readonly components: Component[] = [];

    public push(type: AnyCT, entity: Entity, component: Component): void {
        this.types.push(type);
        this.entities.push(entity);
        this.components.push(component);
    }

    public clear(): void {
        this.types.length = 0;
        this.entities.length = 0;
        this.components.length = 0;
    }
}

export class EntityManager implements EntityWriteOptions, EntityReadOptions {

    private _hooksRunning = NO_HOOKS_RUNNING;
    private _addedHookDeferrals = NO_DEFERRALS;
    private _lastNameChangeStamp = 0;
    private readonly _deferredAddedHooks = new DeferredAddedHooks();

    constructor(
        private _world: World,
    ) {
    }

    public get world(): World {
        return this._world;
    }

    private static emptyMap: Map<AnyCT, Component> = new Map();
    private static noTypes: readonly AnyCT[] = [];

    public createEntity(name?: string, components?: readonly Component[]): Entity {
        this.requireNoHookRunning();
        const entity = allocEntityHandle(name);
        if (components === undefined || components.length === 0) return this.attachEntity(entity);

        const tokens = components.map(EntityManager.tokenOf);
        const arch = this._world.archetypes.getOrCreate(tokens);
        arch.addEntityFromList(entity, tokens, components, PLACE_ENABLED);
        setOwner(this._world, entity, arch);
        for (let i = 0; i < components.length; i++) {
            if (tokens.indexOf(tokens[i]) === i) tokens[i].attachCompanions(entity, components[i], this);
        }
        for (let i = 0; i < components.length; i++) {
            if (tokens.indexOf(tokens[i]) === i) this.runAddedHook(tokens[i], entity, components[i]);
        }
        return entity;
    }

    public attachEntity(entity: Entity, components: Map<AnyCT, Component> = EntityManager.emptyMap, enabled: boolean = true): Entity {
        this.requireNoHookRunning();
        const arch = this._world.archetypes.getOrCreate(components.size === 0 ? EntityManager.noTypes : [...components.keys()]);
        arch.addEntity(entity, components, enabled);
        setOwner(this._world, entity, arch as EntityArchetype<AnyCT>);
        for (const [type, component] of components) this.runAddedHook(type, entity, component);
        return entity;
    }

    public destroyEntity(entity: Entity): void {
        this.requireNoHookRunning();
        const arch = getOwner(this._world, entity);
        if (arch === undefined) {
            freeEntityHandle(entity);
            return;
        }
        const removed = arch.hasRemovalHooks ? arch.removalHookComponentsOf(entity) : NO_HOOKED_COMPONENTS;
        arch.removeEntity(entity);
        setOwner(this._world, entity, undefined);
        freeEntityHandle(entity);
        const hookTypes = arch.removalHookTypes;
        for (let i = 0; i < removed.length; i++) this.runRemovedHook(hookTypes[i], entity, removed[i]);
    }

    public destroyQuery(entityQuery: EntityQuery<TokensOfList<any[]>, TokensOfList<any[]>>): void {
        this.requireNoHookRunning();
        for (const archetype of entityQuery.archetypes) {
            const removed = archetype.hasRemovalHooks ? archetype.removalHookRows() : undefined;
            const n = archetype.entityCountIncludingDisabled;
            for (let i = 0; i < n; i++) {
                const e = archetype.getEntityAtIndex(i);
                setOwner(this._world, e, undefined);
                freeEntityHandle(e);
            }
            archetype.removeAll();
            if (removed !== undefined) this.runRemovedHooksOfRows(archetype.removalHookTypes, removed);
        }
    }

    public runAddedHook(type: AnyCT, entity: Entity, component: Component): void {
        if (type.onAdded === undefined) return;
        if (this._addedHookDeferrals !== NO_DEFERRALS) {
            this._deferredAddedHooks.push(type, entity, component);
            return;
        }
        this._hooksRunning++;
        try {
            type.runAddedHook(this._world, entity, component);
        } finally {
            this._hooksRunning--;
        }
    }

    public runRemovedHook(type: AnyCT, entity: Entity, component: Component): void {
        if (type.onRemoved === undefined) return;
        this._hooksRunning++;
        try {
            type.runRemovedHook(this._world, entity, component);
        } finally {
            this._hooksRunning--;
        }
    }

    public deferringAddedHooks(apply: () => void): void {
        this._addedHookDeferrals++;
        try {
            apply();
        } finally {
            this._addedHookDeferrals--;
            if (this._addedHookDeferrals === NO_DEFERRALS) this.runDeferredAddedHooks();
        }
    }

    private runDeferredAddedHooks(): void {
        const deferred = this._deferredAddedHooks;
        try {
            for (let i = 0; i < deferred.types.length; i++) this.runAddedHook(deferred.types[i], deferred.entities[i], deferred.components[i]);
        } finally {
            deferred.clear();
        }
    }

    private runRemovedHooksOfRows(hookTypes: readonly AnyCT[], removed: RemovedRows<AnyCT>): void {
        const entities = removed.entities, componentsByHookType = removed.componentsByHookType;
        for (let row = 0; row < entities.length; row++) {
            for (let i = 0; i < hookTypes.length; i++) this.runRemovedHook(hookTypes[i], entities[row], componentsByHookType[i][row]);
        }
    }

    private requireNoHookRunning(): void {
        if (this._hooksRunning !== NO_HOOKS_RUNNING) throw new Error("A component's onAdded or onRemoved hook tried to change the world's structure; hooks may change component data but not add, remove or delete");
    }

    public addComponent<T extends Component>(entity: Entity, component: T): Readonly<T> {
        this.addComponentUnlessPresent(entity, component);
        return component;
    }

    public addTrackedComponent<T extends Component>(entity: Entity, component: T): T {
        this.addComponentUnlessPresent(entity, component);
        return persistentTrackComponent(entity, component);
    }

    public addComponents(entity: Entity, components: readonly Component[]): void {
        this.requireNoHookRunning();
        const currentArch = requireOwner(this._world, entity);
        const tokens = components.map(EntityManager.tokenOf);
        const added: number[] = [];
        for (let i = 0; i < tokens.length; i++) {
            if (currentArch.getColumn(tokens[i]) === undefined && tokens.indexOf(tokens[i]) === i) added.push(i);
        }
        if (added.length === 0) return;
        if (added.length === 1) {
            this.addComponentUnlessPresent(entity, components[added[0]]);
            return;
        }

        const data = currentArch.getDataAtEntityUntracked(entity) as Map<AnyCT, Component>;
        for (const i of added) data.set(tokens[i], components[i]);
        const target = this._world.archetypes.getOrCreate([...data.keys()]);
        const enabled = currentArch.isEntityEnabled(entity);
        currentArch.removeEntity(entity);
        target.addEntity(entity, data, enabled);
        setOwner(this._world, entity, target);

        for (const i of added) tokens[i].attachCompanions(entity, components[i], this);
        for (const i of added) this.runAddedHook(tokens[i], entity, components[i]);
    }

    public setEnabledState(entity: Entity, enabled: boolean): void {
        const arch = requireOwner(this._world, entity);
        arch.setEnabledState(entity, enabled);
    }

    public setEnabledStateForQuery(entityQuery: EntityQuery<TokensOfList<any[]>, TokensOfList<any[]>>, enabled: boolean): void {
        for (const archetype of entityQuery.archetypes) {
            archetype.setEnabledStateForAll(enabled);
        }
    }

    private addComponentUnlessPresent<T extends Component>(entity: Entity, component: T): void {
        this.requireNoHookRunning();
        const token = ComponentType.of<T>(component.constructor as ComponentCtor<T>);
        const currentArch = requireOwner(this.world, entity);
        if (currentArch.getColumn(token) !== undefined) {
            return;
        }
        const edge = this._world.archetypes.withAdded(currentArch, token);
        currentArch.moveRowTo(entity, edge.target, edge, component);
        setOwner(this._world, entity, edge.target);

        token.attachCompanions(entity, component, this);
        this.runAddedHook(token, entity, component);
    }

    public setComponent<T extends Component>(entity: Entity, component: T): void {
        this.requireNoHookRunning();
        const token = ComponentType.of<T>(component.constructor as ComponentCtor<T>);

        const currentArch = requireOwner(this._world, entity);
        const componentStore = currentArch.getColumn(token);
        if (componentStore === undefined) {
            throw new Error("component doesnt exist on entity");
        }
        const index = currentArch.getIndexOfEntity(entity)!;

        const replaced = componentStore.get(index);
        componentStore.set(index, component, this._world.changeStamps.current);
        if (replaced !== component) this.runRemovedHook(token, entity, replaced);
        token.attachCompanions(entity, component, this);
        if (replaced !== component) this.runAddedHook(token, entity, component);
    }

    public removeComponent(entity: Entity, key: TokenOrCtor): void {
        this.requireNoHookRunning();
        const token = this.toToken(key);
        const currentArch = requireOwner(this._world, entity);
        const column = currentArch.getColumn(token);
        if (column === undefined) return;
        const removed = token.onRemoved === undefined ? undefined : column.get(currentArch.getIndexOfEntity(entity)!);
        const edge = this._world.archetypes.withRemoved(currentArch, token);
        currentArch.moveRowTo(entity, edge.target, edge, undefined);
        setOwner(this._world, entity, edge.target);
        if (removed !== undefined) this.runRemovedHook(token, entity, removed);
    }

    public hasComponent<T extends Component>(entity: Entity, key: TokenOrCtor): boolean {
        return requireOwner(this._world, entity).getColumn(this.toToken(key)) !== undefined;
    }

    public getComponent<T extends Component>(entity: Entity, key: TokenOrCtor): T | undefined {
        const token = this.toToken(key);
        const arch = getOwner(this._world, entity);
        if (!arch) return undefined;

        const store = arch.getColumn(token);
        if (store === undefined) return undefined;
        const index = arch.getIndexOfEntity(entity);
        if (index === undefined) return undefined;
        const component = store.get(index);
        if (component === undefined) return undefined;
        return persistentTrackComponent(entity, component) as T;
    }

    public isEnabled(entity: Entity): boolean {
        const arch = getOwner(this._world, entity);
        if (!arch) throw new Error("Has entity been created by the EntityManager?");
        return arch.isEntityEnabled(entity);
    }

    public exists(entity: Entity): boolean {
        const arch = getOwner(this._world, entity);
        return arch !== undefined;

    }

    public nameOf(entity: Entity): string | undefined {
        return getEntityName(entity);
    }

    public setName(entity: Entity, name: string | undefined): void {
        requireOwner(this._world, entity);
        if (getEntityName(entity) === name) return;
        setEntityName(entity, name);
        this._lastNameChangeStamp = this._world.changeStamps.current;
    }

    public get lastNameChangeStamp(): number {
        return this._lastNameChangeStamp;
    }

    private static tokenOf(component: Component): AnyCT {
        return ComponentType.of(component.constructor as ComponentCtor<Component>);
    }

    private toToken(key: TokenOrCtor): AnyCT {
        return (typeof key === "function")
            ? ComponentType.of(key as ComponentCtor<Component>)
            : (key as AnyCT);
    }
}
