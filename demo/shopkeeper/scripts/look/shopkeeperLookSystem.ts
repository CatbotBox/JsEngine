import {SpriteAnimator} from "@jsengine/engine/animation";
import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {Customer, CustomerMood, Shopkeeper, ShopSalePopup} from "../components";
import {ShopCustomerSystem} from "../customerSystem";
import {ShopActionSystem} from "../shopActionSystem";
import {ShopSystem} from "../shopSystem";
import {ShopConfig, ShopPhase, ShopState} from "../../generated/resources";

const SHOPKEEPERS = {write: {animator: SpriteAnimator}};
const CUSTOMERS = {read: {customer: Customer}};
const POPUPS = {read: {popup: ShopSalePopup}};

const ShopkeeperClip = {
    Idle: "idle",
    Think: "think",
    Sale: "sale",
    GreatSale: "greatSale",
    Shocked: "shocked",
} as const;

type ShopkeeperClip = typeof ShopkeeperClip[keyof typeof ShopkeeperClip];

function answerTo({mood, moodMs, leaving}: Readonly<Customer>, reply: string, showMs: number): ShopkeeperClip {
    if (leaving && moodMs < showMs) return mood === CustomerMood.Happy ? ShopkeeperClip.Sale : mood === CustomerMood.Stormed ? ShopkeeperClip.Shocked : ShopkeeperClip.Idle;
    return !leaving && reply !== "" ? ShopkeeperClip.Think : ShopkeeperClip.Idle;
}

export class ShopkeeperLookSystem extends ShopSystem {
    private readonly _shopkeepers = this.createEntityQuery([Shopkeeper, SpriteAnimator]);
    private readonly _customers = this.createEntityQuery([Customer]);
    private readonly _popups = this.createEntityQuery([ShopSalePopup]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopCustomerSystem, ShopActionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this.requireAnyForUpdate(this._shopkeepers);
    }

    onUpdate(): void {
        const clip = this.shownClip();
        this._shopkeepers.stream(SHOPKEEPERS, INCLUDING_DISABLED).consume(({animator}) => {
            if (animator.clip === clip) return Unchanged;
            animator.play(clip);
            return undefined;
        });
    }

    private shownClip(): ShopkeeperClip {
        const {phase, customer} = this.world.resources.get(ShopState), reply = customer?.visit.reply ?? "", showMs = this.world.resources.get(ShopConfig).reactions.showMs;
        if (phase === ShopPhase.Won) return ShopkeeperClip.GreatSale;
        if (phase === ShopPhase.Bankrupt) return ShopkeeperClip.Shocked;
        let clip: ShopkeeperClip = ShopkeeperClip.Idle;
        this._customers.stream(CUSTOMERS, ENTITIES_INCLUDING_DISABLED).consume(({customer}) => {
            clip = answerTo(customer, reply, showMs);
        });
        this._popups.stream(POPUPS, ENTITIES_INCLUDING_DISABLED).consume(({popup}) => {
            if (popup.great) clip = ShopkeeperClip.GreatSale;
        });
        return clip;
    }
}
