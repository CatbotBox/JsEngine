import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {DEFAULT_COMPONENT_CATEGORY, categoryOf} from "@jsengine/engine/scene";
import type {ComponentSchema, ComponentSchemaRegistry} from "@jsengine/engine/scene";

export interface LookedWorld {
    readonly world: World;
    readonly registry: ComponentSchemaRegistry;
}

export interface EntityGroup {
    readonly name: string;
    readonly entities: readonly Entity[];
}

const UNNAMED = "without a name";

export function groupNameOf({world}: LookedWorld, entity: Entity): string {
    return world.entityManager.nameOf(entity) ?? UNNAMED;
}

export function entityGroupsOf(looked: LookedWorld): readonly EntityGroup[] {
    const groups = new Map<string, Entity[]>();
    for (const entity of looked.world.entities()) {
        const name = groupNameOf(looked, entity), group = groups.get(name);
        if (group === undefined) groups.set(name, [entity]);
        else group.push(entity);
    }
    const sorted = [...groups].map(([name, entities]) => ({name, entities: entities.sort((a, b) => Number(a) - Number(b))}));
    return sorted.sort((a, b) => b.entities.length - a.entities.length || a.name.localeCompare(b.name));
}

export class WorldLook {
    public isUnfolded = false;
    public showsPage = false;
    public group: string | undefined;
    public entity: Entity = NULL_ENTITY;
    public sought: string | undefined;
    private readonly _unfolded = new Map<string, boolean>();
    private _version = 0;

    public get version(): number {
        return this._version;
    }

    public foldList(): void {
        this.isUnfolded = !this.isUnfolded;
        this._version++;
    }

    public showExample(): void {
        if (this.showsPage) this.forget();
        this.showsPage = false;
        this._version++;
    }

    public showPage(): void {
        if (!this.showsPage) this.forget();
        this.showsPage = true;
        this._version++;
    }

    public forget(): void {
        this.group = undefined;
        this.entity = NULL_ENTITY;
        this._version++;
    }

    public chooseGroup(looked: LookedWorld, name: string): void {
        if (this.group === name) this.forget();
        else this.choose(name, entityGroupsOf(looked).find(group => group.name === name)?.entities[0]);
    }

    public chooseEntity(looked: LookedWorld, entity: Entity, component: string): void {
        this.isUnfolded = true;
        this.showsPage = false;
        this.choose(groupNameOf(looked, entity), entity);
        this._unfolded.set(component, true);
        this.sought = component;
    }

    public stepEntity(looked: LookedWorld, steps: number): void {
        const entities = entityGroupsOf(looked).find(({name}) => name === this.group)?.entities ?? [];
        this._version++;
        if (entities.length > 0) this.entity = entities[(entities.indexOf(this.entity) + steps + entities.length) % entities.length];
    }

    public replaceMissing(groups: readonly EntityGroup[]): void {
        if (this.group === undefined) return;
        const entities = groups.find(({name}) => name === this.group)?.entities;
        if (entities === undefined) this.forget();
        else if (!entities.includes(this.entity)) this.entity = entities[0];
    }

    public isComponentUnfolded(schema: ComponentSchema): boolean {
        return this._unfolded.get(schema.name) ?? categoryOf(schema) === DEFAULT_COMPONENT_CATEGORY;
    }

    public foldComponent(schema: ComponentSchema | undefined): void {
        this._version++;
        if (schema !== undefined) this._unfolded.set(schema.name, !this.isComponentUnfolded(schema));
    }

    private choose(name: string, entity: Entity | undefined): void {
        this.group = entity === undefined ? undefined : name;
        this.entity = entity ?? NULL_ENTITY;
        this._version++;
    }
}
