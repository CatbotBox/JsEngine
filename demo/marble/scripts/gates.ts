import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {Velocity} from "@jsengine/engine/motion";
import {BLACK_RGB} from "@jsengine/engine/rendering";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import type {Mesh} from "@jsengine/engine/rendering/3d";
import {LocalPosition} from "@jsengine/engine/translation";
import {EFFECTS_BUS} from "./audioBuses";
import {richLooksShown} from "./looks/visuals";
import {FloorSwitch, SwitchGate} from "./pieceComponents";
import {MarbleConfig, MarbleState} from "../generated/config";
import type {Gates, SwitchChannel} from "../generated/config";

const NO_CHANNELS = 0;
const CHANNEL_BIT = 1;
const STILL = 0;
const NO_STEP_SECONDS = 0;
const NO_GATES_CLOSED = 0;
const SETTLED_UNITS = 1e-4;
const SWITCH_ROWS = {read: {floorSwitch: FloorSwitch}};
const GATE_ROWS = {read: {position: LocalPosition}, write: {gate: SwitchGate, velocity: Velocity, mesh: RenderMesh}};

export function switchChannelOf(config: MarbleConfig, channel: number): SwitchChannel | undefined {
    const channels = config.switches.channels;
    return channels[channel % channels.length];
}

export function channelMeshOr(meshOrUndefined: Mesh | undefined, current: Mesh | undefined): Mesh | undefined {
    return meshOrUndefined ?? current;
}

export class SwitchGateSystem extends System {
    private readonly switches = this.createEntityQuery([FloorSwitch]);
    private readonly gates = this.createEntityQuery([SwitchGate, LocalPosition, Velocity, RenderMesh]);
    private _openChannels = NO_CHANNELS;
    private _stepSeconds = NO_STEP_SECONDS;
    private _rich = false;
    private _closed = NO_GATES_CLOSED;
    private _config!: MarbleConfig;
    private _tuning!: Gates;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.gates);
    }

    onUpdate(): void {
        this._config = this.world.resources.get(MarbleConfig);
        this._tuning = this._config.gates;
        this._stepSeconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        this._openChannels = NO_CHANNELS;
        this._closed = NO_GATES_CLOSED;
        this._rich = richLooksShown(this.world);
        this.switches.stream(SWITCH_ROWS).consume(this.collectOpenChannel);
        this.gates.stream(GATE_ROWS).consume(this.move);
        const clip = this._config.sounds.gateClose;
        if (this._closed > NO_GATES_CLOSED && clip !== undefined) AudioOneShot.play(this.world, clip, {volume: this._tuning.closeVolume, bus: EFFECTS_BUS});
    }

    private readonly collectOpenChannel = ({floorSwitch}: {floorSwitch: Readonly<Pick<FloorSwitch, "pressed" | "channel">>}): typeof Unchanged => {
        if (floorSwitch.pressed) this._openChannels |= CHANNEL_BIT << floorSwitch.channel;
        return Unchanged;
    };

    private readonly move = ({position, gate, velocity, mesh}: {position: Readonly<Pick<LocalPosition, "y">>; gate: SwitchGate; velocity: Velocity; mesh: RenderMesh}): typeof Unchanged | undefined => {
        const open = (this._openChannels & (CHANNEL_BIT << gate.channel)) !== NO_CHANNELS, tuning = this._tuning;
        if (gate.open && !open) this._closed++;
        const targetY = open ? gate.closedYUnits - tuning.sinkUnits : gate.closedYUnits;
        const offsetUnits = targetY - position.y, settled = Math.abs(offsetUnits) < SETTLED_UNITS || this._stepSeconds <= NO_STEP_SECONDS;
        const speed = settled ? STILL : Math.max(-tuning.speedUnitsPerSecond, Math.min(tuning.speedUnitsPerSecond, offsetUnits / this._stepSeconds));
        const channel = switchChannelOf(this._config, gate.channel), color = channel?.color ?? BLACK_RGB, look = this._rich ? mesh.mesh : channelMeshOr(channel?.gateMesh, mesh.mesh);
        if (gate.open === open && velocity.yUnitsPerSecond === speed && mesh.color === color && mesh.mesh === look) return Unchanged;
        gate.open = open;
        velocity.yUnitsPerSecond = speed;
        mesh.color = color;
        mesh.mesh = look;
        return undefined;
    };
}
