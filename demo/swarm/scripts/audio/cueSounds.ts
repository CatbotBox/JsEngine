import type {World} from "@jsengine/engine/core";
import {playCueOncePerTick, soundsOf} from "./soundPlayback";

export function playUiNavigateSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).uiNavigate);
}

export function playUiConfirmSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).uiConfirm);
}

export function playAugmentOfferedSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).augmentOffered);
}

export function playAugmentPickedSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).augmentPicked);
}

export function playRerollSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).reroll);
}

export function playSkipSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).skip);
}

export function playUnlockSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).unlock);
}

export function playBossIntroSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).bossIntro);
}

export function playNewHighScoreSound(world: World): void {
    playCueOncePerTick(world, soundsOf(world).newHighScore);
}
