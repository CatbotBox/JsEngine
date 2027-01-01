import {AudioMixer} from "@jsengine/engine/audio";
import {System} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {EFFECTS_BUS, MUSIC_BUS} from "./audioBuses";
import {fractionOfPercent} from "./fractions";
import {loadedSettingsOf} from "./loadedSettings";
import {MarbleConfig, MarbleSettings} from "../generated/resources";

function busVolumeOrUndefined(settings: MarbleSettings, busName: string): number | undefined {
    switch (busName) {
        case MUSIC_BUS:
            return fractionOfPercent(settings.musicVolumePercent);
        case EFFECTS_BUS:
            return fractionOfPercent(settings.effectsVolumePercent);
        default:
            return undefined;
    }
}

export class MarbleVolumeSystem extends System {
    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleSettings);
        this.requireResourceForUpdate(AudioMixer);
    }

    onUpdate(): void {
        const settings = loadedSettingsOf(this.world), buses = this.world.resources.get(AudioMixer).buses;
        for (let i = 0; i < buses.length; i++) {
            const volume = busVolumeOrUndefined(settings, buses[i].name);
            if (volume !== undefined && buses[i].volume !== volume) buses[i].volume = volume;
        }
    }
}
