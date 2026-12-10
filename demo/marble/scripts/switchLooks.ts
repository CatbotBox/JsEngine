import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalScale, Parent} from "@jsengine/engine/translation";
import {channelColorOf} from "./gates";
import {FloorSwitch, LATCHING_SWITCH_MS, SwitchButton} from "./pieceComponents";
import {FloorSwitchSystem} from "./switches";
import {MarbleConfig} from "../generated/config";

const EVEN = 2;
const WHOLE = 1;
const BUTTON_ROWS = {read: {parent: Parent, button: SwitchButton}, write: {scale: LocalScale, mesh: RenderMesh}};

export class SwitchLookSystem extends System {
    private readonly buttons = this.createEntityQuery([SwitchButton, Parent, LocalScale, RenderMesh]);
    private _config!: MarbleConfig;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [FloorSwitchSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireAnyForUpdate(this.buttons);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(MarbleConfig);
        this.buttons.stream(BUTTON_ROWS).consume(this.paint);
    }

    private colorOf(floorSwitch: FloorSwitch): number {
        const tuning = this._config.switches, lit = channelColorOf(this._config, floorSwitch.channel);
        if (!floorSwitch.pressed) return lit;
        if (floorSwitch.openMs === LATCHING_SWITCH_MS) return tuning.pressedColor;
        const blinkOff = floorSwitch.remainingMs < tuning.warningMs && Math.floor(floorSwitch.remainingMs / tuning.blinkPeriodMs) % EVEN === WHOLE;
        return blinkOff ? tuning.pressedColor : lit;
    }

    private readonly paint = ({parent, button, scale, mesh}: {parent: Readonly<Pick<Parent, "entity">>; button: Readonly<Pick<SwitchButton, "halfUnits">>; scale: LocalScale; mesh: RenderMesh}): typeof Unchanged | undefined => {
        const floorSwitch = this.world.entityManager.getComponent<FloorSwitch>(parent.entity, FloorSwitch);
        if (floorSwitch === undefined) return Unchanged;
        const timing = floorSwitch.pressed && floorSwitch.openMs > LATCHING_SWITCH_MS;
        const half = timing ? button.halfUnits * floorSwitch.remainingMs / floorSwitch.openMs : button.halfUnits, color = this.colorOf(floorSwitch);
        if (scale.x === half && scale.z === half && mesh.color === color) return Unchanged;
        scale.x = scale.z = half;
        mesh.color = color;
        return undefined;
    };
}
