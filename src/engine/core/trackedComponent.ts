import type {Entity} from "./entity";
import type {Component, ComponentCtor} from "./component";
import {ComponentType} from "./componentType";
import {getOwnerInferred} from "./ownership";

abstract class ChangeTracking implements ProxyHandler<Component> {
    public set(target: Component, property: string | symbol, value: unknown, receiver: unknown): boolean {
        if (Reflect.get(target, property, receiver) === value) return true;
        this.modified();
        return Reflect.set(target, property, value, receiver);
    }

    protected abstract modified(): void;
}

class EntityChangeTracking extends ChangeTracking {
    public constructor(private readonly entity: Entity, private readonly componentType: ComponentType<Component>) {
        super();
    }

    protected modified(): void {
        const archetype = getOwnerInferred(this.entity);
        const column = archetype?.getColumn(this.componentType);
        if (archetype !== undefined && column !== undefined) column.lastChangeStamp = archetype.changeStamps.current;
    }
}

class NotifyingTracking extends ChangeTracking {
    public constructor(private readonly notify: () => void) {
        super();
    }

    protected modified(): void {
        this.notify();
    }
}

export function persistentTrackComponent<T extends Component>(entity: Entity, target: T): T {
    return new Proxy<Component>(target, new EntityChangeTracking(entity, ComponentType.of(target.constructor as ComponentCtor<T>))) as T;
}

export function trackComponent<T extends Component>(target: T, modified: () => void): T {
    return new Proxy<Component>(target, new NotifyingTracking(modified)) as T;
}
