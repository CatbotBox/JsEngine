import {ComponentType, ComponentOf, Component, ComponentCtor} from "./component";
import {persistentTrackComponent} from "./trackedComponent";
import {Entity} from "./entity";
import {getOwner} from "./ownership";
import {WorldSource} from "./worldSource";

export class ComponentLookup<T extends Component, CT extends ComponentType<T> = ComponentType<T>> {
    public readonly token: ComponentType<T>

    constructor(public readonly worldSource: WorldSource, componentType: ComponentCtor<T>) {
        this.token = ComponentType.of(componentType);
    }

    public tryGetComponent(entity: Entity, readonly?: false): ComponentOf<CT> | undefined
    public tryGetComponent(entity: Entity, readonly: true): Readonly<ComponentOf<CT>> | undefined
    public tryGetComponent(entity: Entity, readonly: boolean = false): ComponentOf<CT> | undefined {
        const archetype = getOwner(this.worldSource.world, entity);
        if (!archetype) return undefined;
        const componentStore = archetype.getColumn(this.token);
        if (!componentStore) return undefined;
        const id = archetype.getIndexOfEntity(entity);
        if (id === undefined) return undefined;
        const component = componentStore.get(id);
        if (readonly) return component;
        return persistentTrackComponent(entity, component);
    }
}
