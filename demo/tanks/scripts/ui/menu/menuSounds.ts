import type {World} from "@jsengine/engine/core";
import {TanksConfig} from "../../../generated/config";
import type {TankSound, TankSoundsConfig} from "../../../generated/config";
import {TankSoundPlayer} from "../../audio/tankSoundPlayer";
import {TanksMenuAction} from "./menuComponents";

export const MenuSound = {
    Move: "move",
    Confirm: "confirm",
    Back: "back",
    Denied: "denied",
} as const;

export type MenuSound = typeof MenuSound[keyof typeof MenuSound];

function tankSoundOf(sounds: TankSoundsConfig, sound: MenuSound): TankSound {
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
    world.resources.getOrCreate(TankSoundPlayer).playInMenu(world, tankSoundOf(world.resources.get(TanksConfig).sounds, sound));
}

export function choiceSoundOf(action: TanksMenuAction): MenuSound | undefined {
    switch (action) {
        case TanksMenuAction.Setting:
        case TanksMenuAction.Fullscreen:
            return undefined;
        case TanksMenuAction.Mode:
        case TanksMenuAction.Difficulty:
        case TanksMenuAction.Stage:
        case TanksMenuAction.RecordsTable:
            return MenuSound.Move;
        case TanksMenuAction.CloseRecords:
        case TanksMenuAction.CloseStats:
        case TanksMenuAction.CancelReset:
        case TanksMenuAction.CloseControls:
        case TanksMenuAction.CloseSettings:
            return MenuSound.Back;
        default:
            return MenuSound.Confirm;
    }
}

export function playChoiceSound(world: World, action: TanksMenuAction): void {
    const sound = choiceSoundOf(action);
    if (sound !== undefined) playMenuSound(world, sound);
}
