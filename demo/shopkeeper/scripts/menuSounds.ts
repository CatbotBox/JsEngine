import type {VariedSound} from "@jsengine/engine/audio";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {MenuCue, MenuCues} from "@jsengine/engine/ui/gameMenu";
import {ShopPauseSystem} from "./pauseMenu";
import {ShopActionSystem} from "./shopActionSystem";
import {playShopSound} from "./shopSounds";
import {ShopSystem} from "./shopSystem";
import {ShopTitleSystem} from "./titleMenu";
import {ShopConfig} from "../generated/resources";
import type {ShopSounds} from "../generated/resources";

function soundOf({menuMove, menuConfirm}: ShopSounds, cue: MenuCue): VariedSound | undefined {
    switch (cue) {
        case MenuCue.Move:
            return menuMove;
        case MenuCue.Confirm:
            return menuConfirm;
        default:
            return undefined;
    }
}

export class ShopMenuSoundSystem extends ShopSystem {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopTitleSystem, ShopPauseSystem, ShopActionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.world.resources.getOrCreate(MenuCues);
    }

    onUpdate(): void {
        const {sounds} = this.world.resources.get(ShopConfig);
        for (const cue of this.world.resources.getOrCreate(MenuCues).take()) {
            const sound = soundOf(sounds, cue);
            if (sound !== undefined) playShopSound(this.world, sound);
        }
    }
}
