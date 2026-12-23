import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {BLACK_RGB} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {LocalScale, Parent} from "@jsengine/engine/translation";
import {channelMeshOr, switchChannelOf} from "./gates";
import {FloorSwitch, LATCHING_SWITCH_MS, SwitchButton} from "./pieceComponents";
import {richLooksShown} from "./looks/visuals";
import {FloorSwitchSystem} from "./switches";
import {MarbleConfig} from "../generated/config";

const EVEN = 2;
const ODD = 1;
const BUTTON_ROWS = {read: {parent: Parent, button: SwitchButton}, write: {scale: LocalScale, mesh: RenderMesh}};

export function switchLitColor(config: MarbleConfig, {channel, pressed, openMs, remainingMs}: Readonly<Pick<FloorSwitch, "channel" | "pressed" | "openMs" | "remainingMs">>): number {
    const tuning = config.switches, lit = switchChannelOf(config, channel)?.color ?? BLACK_RGB;
    if (!pressed || openMs === LATCHING_SWITCH_MS) return lit;
    return remainingMs < tuning.warningMs && Math.floor(remainingMs / tuning.blinkPeriodMs) % EVEN === ODD ? tuning.pressedColor : lit;
}

export class SwitchLookSystem extends System {
    private readonly buttons = this.createEntityQuery([SwitchButton, Parent, LocalScale, RenderMesh]);
    private _config!: MarbleConfig;
    private _rich = false;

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
        this._rich = richLooksShown(this.world);
        this.buttons.stream(BUTTON_ROWS).consume(this.paint);
    }

    private colorOf(floorSwitch: FloorSwitch): number {
        const latched = floorSwitch.pressed && floorSwitch.openMs === LATCHING_SWITCH_MS;
        return latched ? this._config.switches.pressedColor : switchLitColor(this._config, floorSwitch);
    }

    private readonly paint = ({parent, button, scale, mesh}: {parent: Readonly<Pick<Parent, "entity">>; button: Readonly<Pick<SwitchButton, "halfUnits">>; scale: LocalScale; mesh: RenderMesh}): typeof Unchanged | undefined => {
        const floorSwitch = this.world.entityManager.getComponent<FloorSwitch>(parent.entity, FloorSwitch);
        if (floorSwitch === undefined) return Unchanged;
        const timing = floorSwitch.pressed && floorSwitch.openMs > LATCHING_SWITCH_MS;
        const half = timing ? button.halfUnits * floorSwitch.remainingMs / floorSwitch.openMs : button.halfUnits, color = this.colorOf(floorSwitch);
        const channel = switchChannelOf(this._config, floorSwitch.channel), look = channelMeshOr(this._rich ? channel?.symbolMesh : channel?.buttonMesh, mesh.mesh);
        if (scale.x === half && scale.z === half && mesh.color === color && mesh.mesh === look) return Unchanged;
        scale.x = scale.z = half;
        mesh.color = color;
        mesh.mesh = look;
        return undefined;
    };
}
