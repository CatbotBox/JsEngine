import type {World} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import type {AudioClip} from "@jsengine/engine/audio";
import {EFFECT_OPTIONS} from "./audioBuses";
import {MarbleConfig} from "../generated/config";
import type {MarbleSounds} from "../generated/config";

export const MenuSound = {
    Move: "move",
    Confirm: "confirm",
    Back: "back",
    Denied: "denied",
} as const;

export type MenuSound = typeof MenuSound[keyof typeof MenuSound];

function clipOf(sounds: MarbleSounds, sound: MenuSound): AudioClip | undefined {
    switch (sound) {
        case MenuSound.Move:
            return sounds.menuMove;
        case MenuSound.Confirm:
            return sounds.menuConfirm;
        case MenuSound.Back:
            return sounds.menuBack;
        case MenuSound.Denied:
            return sounds.menuDenied;
    }
}

export function playMenuSound(world: World, sound: MenuSound): void {
    const clip = clipOf(world.resources.get(MarbleConfig).sounds, sound);
    if (clip !== undefined) AudioOneShot.play(world, clip, EFFECT_OPTIONS);
}
