import {SpriteAnimator} from "@jsengine/engine/animation";
import {ENTITIES_INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {Customer} from "../components";
import {ShopCustomerSystem} from "../customerSystem";
import {Puff, puffAt} from "../effects";
import {ShopActionSystem} from "../shopActionSystem";
import {ShopSystem} from "../shopSystem";
import {CustomerClip, customerClipOf} from "./customerClips";
import {stanceOf} from "../manners";
import {isLastChance} from "../visitView";
import {ShopConfig, ShopPeople, ShopStance, ShopState} from "../../generated/resources";

const CUSTOMERS = {read: {customer: Customer, position: LocalPosition}, write: {sprite: Sprite, animator: SpriteAnimator}};
const USUAL_SPEED = 1;
const SHOWN = 1;

export class ShopCustomerLookSystem extends ShopSystem {
    private readonly _customers = this.createEntityQuery([Customer, LocalPosition, Sprite, SpriteAnimator]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopCustomerSystem, ShopActionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireAnyForUpdate(this._customers);
    }

    onUpdate(): void {
        const {counterXUnits, doorXUnits, entrance, reactions, effects} = this.world.resources.get(ShopConfig), stormOut = reactions.stormOut;
        const visit = this.world.resources.get(ShopState).customer?.visit, lastChance = visit !== undefined && isLastChance(visit);
        const stance = visit === undefined ? ShopStance.Rest : stanceOf(this.world.resources.get(ShopPeople), visit);
        this._customers.stream(CUSTOMERS, ENTITIES_INCLUDING_DISABLED).consume(({customer, position, sprite, animator}) => {
            const clip = customerClipOf(customer, {atCounter: position.x === counterXUnits, lastChance, stance}, stormOut);
            sprite.opacity = Math.min(SHOWN, Math.abs(position.x - doorXUnits) / entrance.fadeInUnits);
            if (animator.clip === clip) return;
            animator.play(clip);
            animator.speed = clip === CustomerClip.LeaveAngry ? stormOut.speedFactor : USUAL_SPEED;
            if (clip === CustomerClip.LeaveAngry) puffAt(this.world, Puff.Dust, {x: position.x, y: position.y + effects.puffs.feetUnits});
        });
    }
}
