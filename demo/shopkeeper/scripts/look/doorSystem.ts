import {SpriteAnimator} from "@jsengine/engine/animation";
import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {Customer, ShopDoor} from "../components";
import {ShopCustomerSystem} from "../customerSystem";
import {Puff, puffAt} from "../effects";
import {ShopActionSystem} from "../shopActionSystem";
import {ShopSystem} from "../shopSystem";
import {ShopConfig} from "../../generated/resources";

const DOORS = {write: {animator: SpriteAnimator}};
const CUSTOMERS = {read: {customer: Customer, position: LocalPosition}};

const DoorClip = {
    Open: "open",
    Shut: "shut",
} as const;

export class ShopDoorSystem extends ShopSystem {
    private readonly _doors = this.createEntityQuery([ShopDoor, SpriteAnimator]);
    private readonly _customers = this.createEntityQuery([Customer, LocalPosition]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopCustomerSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [...super.updateBefore(), ShopActionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireAnyForUpdate(this._doors);
    }

    onUpdate(): void {
        const {doorXUnits, entrance, effects} = this.world.resources.get(ShopConfig);
        let passing = false, feetY = 0;
        this._customers.stream(CUSTOMERS, ENTITIES_INCLUDING_DISABLED).consume(({position}) => {
            if (Math.abs(position.x - doorXUnits) >= entrance.openUnits) return;
            passing = true;
            feetY = position.y + effects.puffs.feetUnits;
        });
        const clip = passing ? DoorClip.Open : DoorClip.Shut;
        this._doors.stream(DOORS, INCLUDING_DISABLED).consume(({animator}) => {
            if (animator.clip === clip) return Unchanged;
            animator.play(clip);
            if (passing) puffAt(this.world, Puff.Dust, {x: doorXUnits, y: feetY});
            return undefined;
        });
    }
}
