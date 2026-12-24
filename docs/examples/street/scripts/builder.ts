import {BeforeTranslationSystemGroup, commandBufferOf, Component, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {LocalPosition} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const LOTS = 6;
const LOT_UNITS = 2.9;

export class Builder extends Component {
    public house: PrefabAsset | undefined = undefined;
}

export class BuildingSystem extends System {
    private readonly _builders = this.createEntityQuery([Builder, LocalPosition]);
    private readonly _built: Entity[] = [];
    private _nextLot = 0;
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (!this.world.resources.get(Input).actionPressed(this._actions.buildHouse)) return;
        const found = this._builders.tryGetSingleton({builder: Builder, firstLot: LocalPosition});
        if (found?.builder.house !== undefined) this.buildHouse(found.builder.house, found.firstLot);
    }

    private buildHouse(prefab: PrefabAsset, firstLot: Readonly<LocalPosition>): void {
        const commands = commandBufferOf(this.world), lot = this._nextLot;
        if (lot in this._built) commands.destroyEntity(this._built[lot]);
        const house = this.world.resources.get(PrefabSpawner).spawn(commands, prefab);
        const position = house.rootComponent(LocalPosition);
        position.x = firstLot.x + lot * LOT_UNITS;
        position.y = firstLot.y;
        position.z = firstLot.z;
        this._built[lot] = house.root;
        this._nextLot = (lot + 1) % LOTS;
    }
}
