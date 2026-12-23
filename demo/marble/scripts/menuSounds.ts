import {AudioOneShot} from "@jsengine/engine/audio";
import type {AudioClip} from "@jsengine/engine/audio";
import {System} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {MenuCue, MenuCues} from "@jsengine/engine/ui/gameMenu";
import {EFFECT_OPTIONS} from "./audioBuses";
import {MarbleConfig} from "../generated/config";
import type {MarbleSounds} from "../generated/config";

function clipOf(sounds: MarbleSounds, cue: MenuCue): AudioClip | undefined {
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
            const clip = clipOf(sounds, cue);
            if (clip !== undefined) AudioOneShot.play(this.world, clip, EFFECT_OPTIONS);
        }
    }
}
