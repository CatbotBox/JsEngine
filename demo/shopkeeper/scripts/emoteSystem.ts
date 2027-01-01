import {SpriteAnimator} from "@jsengine/engine/animation";
import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Customer, CustomerMood, ShopEmote} from "./components";
import {ShopCustomerSystem} from "./customerSystem";
import {ShopActionSystem} from "./shopActionSystem";
import {ShopSystem} from "./shopSystem";
import {isLastChance} from "./visitView";
import {ShopConfig, ShopState} from "../generated/resources";
import type {ReactionConfig, Visit} from "../generated/resources";

const EMOTES = {write: {position: LocalPosition, sprite: Sprite, animator: SpriteAnimator}};
const CUSTOMERS = {read: {customer: Customer, position: LocalPosition}};
const SHOWN = 1;
const HIDDEN = 0;
const FULLY_RISEN = 1;

interface ShownMood {
    readonly mood: CustomerMood;
    readonly ageMs: number;
}

export function shownMoodOf(customer: Readonly<Customer>, visit: Readonly<Visit> | undefined, showMs: number): ShownMood | undefined {
    if (customer.mood !== CustomerMood.None && (customer.leaving || customer.moodMs < showMs)) return {mood: customer.mood, ageMs: customer.moodMs};
    if (customer.leaving || visit === undefined || !isLastChance(visit)) return undefined;
    return {mood: CustomerMood.LastChance, ageMs: customer.moodMs - showMs};
}

export class ShopEmoteSystem extends ShopSystem {
    private readonly _emotes = this.createEntityQuery([ShopEmote, LocalPosition, Sprite, SpriteAnimator]);
    private readonly _customers = this.createEntityQuery([Customer, LocalPosition]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopActionSystem, ShopCustomerSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireAnyForUpdate(this._emotes);
    }

    onUpdate(): void {
        const reactions = this.world.resources.get(ShopConfig).reactions, visit = this.world.resources.get(ShopState).customer?.visit;
        let shown: ShownMood | undefined, xUnits = 0, yUnits = 0;
        this._customers.stream(CUSTOMERS, ENTITIES_INCLUDING_DISABLED).consume(({customer, position}) => {
            shown = shownMoodOf(customer, visit, reactions.showMs);
            if (shown === undefined) return;
            const place = customer.leaving ? reactions.above : reactions.beside;
            xUnits = position.x + place.x;
            yUnits = position.y + place.y + this.popUnitsLeft(shown.ageMs, reactions);
        });
        this._emotes.stream(EMOTES, INCLUDING_DISABLED).consume(({position, sprite, animator}) => {
            if (shown === undefined) {
                if (sprite.opacity === HIDDEN) return Unchanged;
                sprite.opacity = HIDDEN;
                return undefined;
            }
            sprite.opacity = animator.clip === shown.mood ? SHOWN : HIDDEN;
            animator.play(shown.mood);
            position.x = xUnits;
            position.y = yUnits;
            return undefined;
        });
    }

    private popUnitsLeft(ageMs: number, reactions: ReactionConfig): number {
        const left = FULLY_RISEN - Math.min(FULLY_RISEN, ageMs / reactions.popMs);
        return reactions.popUnits * left * left;
    }
}
