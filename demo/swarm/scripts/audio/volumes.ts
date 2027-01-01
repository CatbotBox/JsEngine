import {AudioMixer} from "@jsengine/engine/audio";
import {NetworkRoles, System} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {SwarmConfig} from "../../generated/resources";
import {MUSIC_BUS} from "./music";
import {EFFECTS_BUS} from "./soundPlayback";

function busVolumeOrUndefined(config: SwarmConfig, busName: string): number | undefined {
    switch (busName) {
        case MUSIC_BUS:
            return config.music.volume;
        case EFFECTS_BUS:
            return config.sounds.volume;
        default:
            return undefined;
    }
}

export class SwarmVolumeSystem extends System {
    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(AudioMixer);
    }

    onUpdate(): void {
        const config = this.world.resources.get(SwarmConfig), mixer = this.world.resources.get(AudioMixer);
        if (mixer.volume !== config.masterVolume) mixer.volume = config.masterVolume;
        for (const bus of mixer.buses) {
            const volume = busVolumeOrUndefined(config, bus.name);
            if (volume !== undefined && bus.volume !== volume) bus.volume = volume;
        }
    }
}
