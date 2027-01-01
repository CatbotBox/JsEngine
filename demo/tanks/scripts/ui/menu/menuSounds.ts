import type {VariedSound} from "@jsengine/engine/audio";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {NetworkRoles, System} from "@jsengine/engine/core";
import {MenuCue, MenuCues} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig} from "../../../generated/resources";
import type {TankSoundsConfig} from "../../../generated/resources";
import {TankSoundPlayer} from "../../audio/tankSoundPlayer";

function tankSoundOf(sounds: TankSoundsConfig, cue: MenuCue): VariedSound | undefined {
    switch (cue) {
        case MenuCue.Move:
            return sounds.menuMove;
        case MenuCue.Confirm:
            return sounds.menuConfirm;
        case MenuCue.Back:
            return sounds.menuBack;
        case MenuCue.Denied:
            return sounds.menuDenied;
        case MenuCue.None:
            return undefined;
    }
}

export class TanksMenuSoundSystem extends System {
    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.world.resources.getOrCreate(MenuCues);
    }

    onUpdate(): void {
        const world = this.world, sounds = world.resources.get(TanksConfig).sounds, player = world.resources.getOrCreate(TankSoundPlayer);
        for (const cue of world.resources.getOrCreate(MenuCues).take()) {
            const sound = tankSoundOf(sounds, cue);
            if (sound !== undefined) player.playInMenu(world, sound);
        }
    }
}
