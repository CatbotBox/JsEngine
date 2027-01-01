import {NetworkRoles, System} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {MenuCue, MenuCues} from "@jsengine/engine/ui/gameMenu";
import {SwarmConfig} from "../../generated/resources";
import {playUiConfirmSound, playUiNavigateSound} from "./cueSounds";

export class SwarmMenuSoundSystem extends System {
    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
        this.world.resources.getOrCreate(MenuCues);
    }

    onUpdate(): void {
        for (const cue of this.world.resources.getOrCreate(MenuCues).take()) {
            if (cue === MenuCue.Move) playUiNavigateSound(this.world);
            else if (cue !== MenuCue.Denied) playUiConfirmSound(this.world);
        }
    }
}
