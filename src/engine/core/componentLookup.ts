import {ComponentType, ComponentOf, Component, ComponentCtor} from "./component";
import {persistentTrackComponent} from "./trackedComponent";
import {Entity} from "./entity";
import {AnyCT} from "../util/tokenUtils";
import {getOwner} from "./ownership";
import {WorldSource} from "./worldSource";

export class ComponentLookup<T extends Component, CT extends ComponentType<T> = ComponentType<T>, MISC extends AnyCT[] = []> {
    public readonly token: ComponentType<T>
    private _options?: { filterLastUpdated: number | undefined }

    constructor(public readonly worldSource: WorldSource, componentType: ComponentCtor<T>) {
        this.token = ComponentType.of(componentType);
    }

    public update(options?: { filterLastUpdated: number | undefined }) {
        this._options = options;
    }

    public tryGetComponent(entity: Entity, readonly?: false): ComponentOf<CT> | undefined
    public tryGetComponent(entity: Entity, readonly: true): Readonly<ComponentOf<CT>> | undefined
    public tryGetComponent(entity: Entity, readonly: boolean = false): ComponentOf<CT> | undefined {
        const archetype = getOwner(this.worldSource.world, entity);
        if (!archetype) return undefined;
        const componentStore = archetype.getColumn(this.token);
        if (!componentStore) return undefined;
        if (this._options && this._options.filterLastUpdated !== undefined &&
            (archetype.lastStructuralChangeStamp >= this._options.filterLastUpdated || componentStore.lastChangeStamp >= this._options.filterLastUpdated)) {
            return undefined;
        }
        const id = archetype.getIndexOfEntity(entity);
        if (id === undefined) return undefined;
        const component = componentStore.get(id);
        if (readonly) return component;
        return persistentTrackComponent(entity, component);
    }
}
