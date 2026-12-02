import type {World} from "../core";
import {Input} from "../input/input";
import {NO_MODIFIERS} from "../input/inputEvent";
import {Key} from "../input/key";

const NOT_REPEATED = false;

export function pressKey(world: World, key: Key): void {
    world.resources.getOrCreate(Input).enqueue({type: "keyDown", key, repeat: NOT_REPEATED, ...NO_MODIFIERS});
}

export function releaseKey(world: World, key: Key): void {
    world.resources.getOrCreate(Input).enqueue({type: "keyUp", key, ...NO_MODIFIERS});
}
