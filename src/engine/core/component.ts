import type {Entity} from "./entity";
import type {EntityWriteOptions} from "./entityWriteOptions";
import type {ComponentCtor} from "./componentType";
import type {World} from "./world";
import {ComponentType} from "./componentType";

export {ComponentType} from "./componentType";
export type {ComponentCtor, ComponentOf} from "./componentType";

const CHANGE_SIGNAL: unique symbol = Symbol("changeSignal");

export abstract class Component {

    declare static readonly requires?: readonly ComponentCtor<Component>[];

    static addCompanions?(entity: Entity, component: Component, entityManager: EntityWriteOptions): void;

    static onAdded?(world: World, entity: Entity, component: Component): void;

    static onRemoved?(world: World, entity: Entity, component: Component): void;

    // noinspection JSUnusedLocalSymbols
    private set trackingProxySetTrapTrigger(value: typeof CHANGE_SIGNAL) {
    }

    protected notifyChanged() {
        this.trackingProxySetTrapTrigger = CHANGE_SIGNAL;
    }

    static type<T extends Component>(this: new (...args: any[]) => T): ComponentType<T> {
        return ComponentType.of(this);
    }
}
