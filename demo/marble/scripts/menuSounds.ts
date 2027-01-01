import type {VariedSound} from "@jsengine/engine/audio";
import {System} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {MenuCue, MenuCues} from "@jsengine/engine/ui/gameMenu";
import {playEffect} from "./effectSounds";
import {MarbleConfig} from "../generated/resources";
import type {MarbleSounds} from "../generated/resources";

function soundOf(sounds: MarbleSounds, cue: MenuCue): VariedSound | undefined {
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

export class MarbleMenuSoundSystem extends System {
    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.world.resources.getOrCreate(MenuCues);
    }

    onUpdate(): void {
        const sounds = this.world.resources.get(MarbleConfig).sounds;
        for (const cue of this.world.resources.getOrCreate(MenuCues).take()) {
            const sound = soundOf(sounds, cue);
            if (sound !== undefined) playEffect(this.world, sound);
        }
    }
}
