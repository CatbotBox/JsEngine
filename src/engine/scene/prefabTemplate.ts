import type {Component, ComponentCtor, Entity} from "../core";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Children} from "../translation/children";
import {NO_SPAWNED_ENTITIES} from "./prefabSpawnPlan";
import type {ComponentSpawnPlan} from "./prefabSpawnPlan";

export interface EntitySpawnPlan {
    readonly name: string | undefined;
    readonly enabled: boolean;
    readonly valueComponents: readonly ComponentSpawnPlan[];
    readonly referringComponents: readonly ComponentSpawnPlan[];
}

export interface PrefabChildOrder {
    readonly parentIndex: number;
    readonly childIndices: readonly number[];
}

const DISABLED = false;

export class SpawnedPrefab {
    public constructor(
        public readonly sourcePath: string,
        public readonly entities: readonly Entity[],
        private readonly rootComponents: readonly Component[],
        private readonly rootIndex: number,
    ) {
    }

    public get root(): Entity {
        return this.entities[this.rootIndex];
    }

    public rootComponent<T extends Component>(ctor: ComponentCtor<T>): T {
        for (const component of this.rootComponents) if (component.constructor === ctor) return component as T;
        throw new Error(`Prefab "${this.sourcePath}" has no ${ctor.name} on its root entity`);
    }
}

export class PrefabTemplate {
    private readonly refersToEntities: boolean;
    private readonly disabledIndices: readonly number[];
    private readonly rootDefaults = new Map<ComponentCtor<Component>, Component>();

    public constructor(
        public readonly sourcePath: string,
        private readonly entities: readonly EntitySpawnPlan[],
        private readonly rootIndex: number,
        private readonly childOrders: readonly PrefabChildOrder[],
    ) {
        this.refersToEntities = entities.some(entity => entity.referringComponents.length > 0);
        const disabledIndices: number[] = [];
        entities.forEach((entity, index) => {
            if (!entity.enabled) disabledIndices.push(index);
        });
        this.disabledIndices = disabledIndices;
    }

    public rootComponentDefaults<T extends Component>(ctor: ComponentCtor<T>): Readonly<T> | undefined {
        let component = this.rootDefaults.get(ctor);
        if (component === undefined) {
            const plan = this.entities[this.rootIndex].valueComponents.find(candidate => candidate.ctor === ctor);
            if (plan === undefined) return undefined;
            component = plan.create(NO_SPAWNED_ENTITIES);
            this.rootDefaults.set(ctor, component);
        }
        return component as T;
    }

    public spawn(writer: EntityWriteOptions): SpawnedPrefab {
        const plans = this.entities, rootIndex = this.rootIndex;
        const entities: Entity[] = [];
        const rootComponents: Component[] = [];
        for (let index = 0; index < plans.length; index++) {
            const plan = plans[index];
            const valuePlans = plan.valueComponents;
            const created = index === rootIndex ? rootComponents : [];
            for (let i = 0; i < valuePlans.length; i++) created.push(valuePlans[i].create(NO_SPAWNED_ENTITIES));
            entities.push(writer.createEntity(plan.name, created));
        }
        this.listChildrenInPrefabOrder(writer, entities);
        if (this.refersToEntities) this.addReferringComponents(writer, entities, rootComponents);
        const disabledIndices = this.disabledIndices;
        for (let i = 0; i < disabledIndices.length; i++) writer.setEnabledState(entities[disabledIndices[i]], DISABLED);
        return new SpawnedPrefab(this.sourcePath, entities, rootComponents, rootIndex);
    }

    private listChildrenInPrefabOrder(writer: EntityWriteOptions, entities: readonly Entity[]): void {
        const childOrders = this.childOrders;
        for (let i = 0; i < childOrders.length; i++) {
            const {parentIndex, childIndices} = childOrders[i];
            writer.addComponent(entities[parentIndex], new Children(...childIndices.map(index => entities[index])));
        }
    }

    private addReferringComponents(writer: EntityWriteOptions, entities: readonly Entity[], rootComponents: Component[]): void {
        const plans = this.entities;
        for (let index = 0; index < plans.length; index++) {
            const referringPlans = plans[index].referringComponents;
            if (referringPlans.length === 0) continue;
            const referring: Component[] = [];
            for (const plan of referringPlans) {
                const instance = plan.createReferring(entities);
                if (instance !== undefined) referring.push(instance);
            }
            if (referring.length === 0) continue;
            writer.addComponents(entities[index], referring);
            if (index === this.rootIndex) rootComponents.push(...referring);
        }
    }
}
