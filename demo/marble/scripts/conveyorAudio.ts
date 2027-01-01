import {PlaySessions, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {AudioSource, NO_AUDIO_VOICE} from "@jsengine/engine/audio";
import type {AudioVoice} from "@jsengine/engine/audio";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {EFFECTS_BUS} from "./audioBuses";
import {ConveyorSystem} from "./conveyors";
import {MarbleConfig} from "../generated/resources";

const SILENT = 0;
const NO_SESSIONS_ENDED = 0;
const LOOPING = {volume: SILENT, loop: true, bus: EFFECTS_BUS};

export class ConveyorAudioSystem extends System {
    private hum: AudioVoice = NO_AUDIO_VOICE;
    private volume = SILENT;
    private sessionsEnded = NO_SESSIONS_ENDED;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ConveyorSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
    }

    onUpdate(): void {
        this.forgetVoiceAfterPlayStop();
        const config = this.world.resources.get(MarbleConfig), tuning = config.conveyors, clip = config.sounds.conveyor;
        const carrying = this.world.tryGetSystem(ConveyorSystem)?.carrying === true;
        const wanted = carrying ? tuning.volume : SILENT;
        if (clip === undefined || wanted === this.volume) return;
        if (this.hum === NO_AUDIO_VOICE) this.hum = AudioSource.playClip(this.world, clip, LOOPING);
        const step = tuning.volume * this.world.time.deltaTimeMs / tuning.fadeMs;
        this.volume = Math.max(Math.min(this.volume, wanted + step), Math.min(this.volume + step, wanted));
        AudioSource.setClipVolume(this.world, this.hum, this.volume);
    }

    private forgetVoiceAfterPlayStop(): void {
        const ended = this.world.resources.tryGet(PlaySessions)?.endedCount ?? NO_SESSIONS_ENDED;
        if (ended === this.sessionsEnded) return;
        this.sessionsEnded = ended;
        this.hum = NO_AUDIO_VOICE;
        this.volume = SILENT;
    }
}
