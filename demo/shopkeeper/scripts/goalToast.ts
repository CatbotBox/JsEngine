import {Ease, TweenUiOffset} from "@jsengine/engine/animation";
import {commandBufferOf} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {Vec2} from "@jsengine/engine/math";
import {requirePrefab, SpawnedPiece} from "@jsengine/engine/scene";
import {UiOffset, UiText} from "@jsengine/engine/ui";
import {CONFIG_FILE} from "./configFile";
import {ShopCustomerSystem} from "./customerSystem";
import {ShopActionSystem} from "./shopActionSystem";
import {decorUnlockedBy} from "./shopDecor";
import {shopGoalsOf} from "./shopGoals";
import {playShopSound} from "./shopSounds";
import {ShopSystem} from "./shopSystem";
import {ShopConfig, ShopPhase, ShopState} from "../generated/resources";

const TOAST_PREFAB_FIELD = "ShopConfig.goalToast.prefab";
const OPEN_PHASES: readonly ShopPhase[] = [ShopPhase.Waiting, ShopPhase.Arriving, ShopPhase.Haggling, ShopPhase.Leaving];

export class ShopGoalToastSystem extends ShopSystem {
    private readonly _toast = new SpawnedPiece(this, "goalToast");
    private _shownMs = 0;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopActionSystem, ShopCustomerSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
    }

    onUpdate(): void {
        if (this.world.resources.get(ShopState).paused) return;
        if (!this._toast.exists) {
            this.showNext();
            return;
        }
        this._shownMs += this.world.time.deltaTimeMs;
        if (this._shownMs < this.world.resources.get(ShopConfig).goalToast.showMs) return;
        this._toast.destroy();
    }

    private showNext(): void {
        const id = shopGoalsOf(this.world).unannounced.shift(), config = this.world.resources.get(ShopConfig), goal = config.goals.find(each => each.id === id);
        if (goal === undefined) return;
        const {prefab, riseUnits, slideMs, shop, evening} = config.goalToast, unlocked = decorUnlockedBy(config, goal.id);
        const spawned = this._toast.spawn(requirePrefab(prefab, TOAST_PREFAB_FIELD, CONFIG_FILE)), offset = spawned.rootComponent(UiOffset);
        const place = OPEN_PHASES.includes(this.world.resources.get(ShopState).phase) ? shop : evening;
        offset.x = place.x;
        offset.y = place.y - riseUnits;
        spawned.rootComponent(UiText).text = unlocked === undefined ? `Goal reached: ${goal.name}` : `Goal reached: ${goal.name}   New: ${unlocked.name}`;
        TweenUiOffset.start(commandBufferOf(this.world), spawned.root, Vec2.alloc(place.x, place.y), slideMs, {ease: Ease.QuadOut});
        playShopSound(this.world, config.sounds.goal);
        this._shownMs = 0;
    }
}
