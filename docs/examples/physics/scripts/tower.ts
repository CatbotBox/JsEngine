import {BeforeTranslationSystemGroup, commandBufferOf, Component, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {HALF, Vec3} from "@jsengine/engine/math";
import {Color} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {LocalPosition, LocalScale} from "@jsengine/engine/translation";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const OVERHANG = 0.25;
const CRATE_COLORS = [Color.hex("#ffcf3a"), Color.hex("#ff8f4a")];

export class Crate extends Component {
}

export class Ball extends Component {
}

export class Tower extends Component {
    public crate: PrefabAsset | undefined = undefined;
    public floors = 7;
    public cratesPerFloor = 5;
    public crateUnits = 1;
}

export class TowerBuildingSystem extends System {
    private readonly _towers = this.createEntityQuery([Tower, LocalPosition]);
    private readonly _crates = this.createEntityQuery([Crate]);
    private readonly _balls = this.createEntityQuery([Ball]);
    private _actions!: ProjectInputActions;
    private _builtFloors = 0;
    private _builtCratesPerFloor = 0;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const found = this._towers.tryGetSingleton({tower: Tower, position: LocalPosition});
        if (found === undefined) return;
        const {tower, position} = found;
        const changed = tower.floors !== this._builtFloors || tower.cratesPerFloor !== this._builtCratesPerFloor;
        if (!changed && !this.world.resources.get(Input).actionPressed(this._actions.again)) return;
        const commands = commandBufferOf(this.world);
        this._crates.stream({}, {includeEntity: true}).forEach(({entity}) => commands.destroyEntity(entity));
        this._balls.stream({}, {includeEntity: true}).forEach(({entity}) => commands.destroyEntity(entity));
        this.build(commands, tower, position);
        this._builtFloors = tower.floors;
        this._builtCratesPerFloor = tower.cratesPerFloor;
    }

    private build(commands: EntityCommandBuffer, tower: Readonly<Tower>, base: Readonly<LocalPosition>): void {
        if (tower.crate === undefined) return;
        const {crateUnits} = tower, spawner = this.world.resources.get(PrefabSpawner);
        for (let floor = 0; floor < tower.floors; floor++) {
            const shift = floor % CRATE_COLORS.length * OVERHANG;
            for (let i = 0; i < tower.cratesPerFloor; i++) {
                const crate = spawner.spawn(commands, tower.crate);
                const position = crate.rootComponent(LocalPosition);
                position.x = base.x + (i + shift - tower.cratesPerFloor * HALF) * crateUnits;
                position.y = base.y + (floor + HALF) * crateUnits;
                position.z = base.z;
                crate.rootComponent(LocalScale).xyz = Vec3.alloc(crateUnits, crateUnits, crateUnits);
                crate.rootComponent(RenderMesh).color = CRATE_COLORS[(floor + i) % CRATE_COLORS.length];
            }
        }
    }
}
