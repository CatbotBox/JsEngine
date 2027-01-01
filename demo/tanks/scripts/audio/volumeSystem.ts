import {AudioMixer} from "@jsengine/engine/audio";
import {MUSIC_BUS_NAME} from "@jsengine/engine/audio/music";
import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import {TanksConfig} from "../../generated/resources";
import {EFFECTS_BUS} from "./tankSoundPlayer";

function busVolumeOrUndefined(config: TanksConfig, busName: string): number | undefined {
    switch (busName) {
        case MUSIC_BUS_NAME:
            return config.music.volume;
        case EFFECTS_BUS:
            return config.sounds.volume;
        default:
            return undefined;
    }
}

export class TanksVolumeSystem extends System {
    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireResourceForUpdate(AudioMixer);
    }

    onUpdate(): void {
        const config = this.world.resources.get(TanksConfig), mixer = this.world.resources.get(AudioMixer);
        if (mixer.volume !== config.masterVolume) mixer.volume = config.masterVolume;
        for (const bus of mixer.buses) {
            const volume = busVolumeOrUndefined(config, bus.name);
            if (volume !== undefined && bus.volume !== volume) bus.volume = volume;
        }
    }
}
