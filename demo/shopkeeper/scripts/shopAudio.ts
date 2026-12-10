import {MusicPlayer} from "@jsengine/engine/audio/music";
import {ShopSystem} from "./shopSystem";
import {applySavedVolumes} from "./volumes";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";

export class ShopAudioSystem extends ShopSystem {
    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        applySavedVolumes(this.world);
    }

    onUpdate(): void {
        const music = this.world.resources.get(ShopConfig).music, state = this.world.resources.get(ShopState);
        const player = this.world.resources.getOrCreate(MusicPlayer);
        const track = state.phase === ShopPhase.Title ? music.title : music.shop;
        if (player.track !== track) player.track = track;
        player.fadeInMs = music.fadeInMs;
        player.fadeOutMs = music.fadeOutMs;
    }
}
