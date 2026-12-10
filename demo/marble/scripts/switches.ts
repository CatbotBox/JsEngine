import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import type {AudioClip} from "@jsengine/engine/audio";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {AfterPhysicsSystemGroup, ContactEvents} from "@jsengine/engine/physics";
import type {ReadonlyContactList} from "@jsengine/engine/physics";
import {EFFECTS_BUS} from "./audioBuses";
import {Marble} from "./components";
import {FloorSwitch, LATCHING_SWITCH_MS} from "./pieceComponents";
import {MarbleConfig, MarblePhase, MarbleState} from "../generated/config";

const RUN_OUT_MS = 0;
const NO_TICKS = 0;
const SWITCH_ROWS = {write: {floorSwitch: FloorSwitch}};

function isTimed(floorSwitch: Readonly<Pick<FloorSwitch, "openMs">>): boolean {
    return floorSwitch.openMs > LATCHING_SWITCH_MS;
}

export class FloorSwitchSystem extends System {
    private readonly presses = new ContactEvents(this, [Marble], {others: [FloorSwitch]});
    private readonly switches = this.createEntityQuery([FloorSwitch]);
    private _deltaMs = RUN_OUT_MS;
    private _ticks = NO_TICKS;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.switches);
    }

    onUpdate(): void {
        const presses = this.presses.update(), state = this.world.resources.get(MarbleState);
        if (state.phase !== MarblePhase.Playing || state.paused) return;
        const config = this.world.resources.get(MarbleConfig);
        this.press(presses.entered, config);
        this.press(presses.stayed, config);
        this._deltaMs = this.world.time.deltaTimeMs;
        this._ticks = NO_TICKS;
        this.switches.stream(SWITCH_ROWS).consume(this.countDown);
        if (this._ticks > NO_TICKS) this.play(config.sounds.switchTick, config.switches.tickVolume);
    }

    private press(touching: ReadonlyContactList, config: MarbleConfig): void {
        for (let k = 0; k < touching.count; k++) this.pressSwitch(touching.otherAt(k), config);
    }

    private pressSwitch(switchEntity: Entity, config: MarbleConfig): void {
        const floorSwitch = this.world.entityManager.getComponent<FloorSwitch>(switchEntity, FloorSwitch);
        if (floorSwitch === undefined) return;
        floorSwitch.remainingMs = floorSwitch.openMs;
        if (floorSwitch.pressed) return;
        floorSwitch.pressed = true;
        this.play(config.sounds.switchOn, config.switches.volume);
    }

    private play(clip: AudioClip | undefined, volume: number): void {
        if (clip !== undefined) AudioOneShot.play(this.world, clip, {volume, bus: EFFECTS_BUS});
    }

    private readonly countDown = ({floorSwitch}: {floorSwitch: FloorSwitch}): typeof Unchanged | undefined => {
        if (!floorSwitch.pressed || !isTimed(floorSwitch)) return Unchanged;
        const before = floorSwitch.remainingMs, after = Math.max(RUN_OUT_MS, before - this._deltaMs);
        floorSwitch.remainingMs = after;
        if (after <= RUN_OUT_MS) floorSwitch.pressed = false;
        else if (Math.ceil(after / MS_PER_SECOND) !== Math.ceil(before / MS_PER_SECOND)) this._ticks++;
        return undefined;
    };
}
