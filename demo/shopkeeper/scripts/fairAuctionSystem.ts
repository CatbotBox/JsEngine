import type {System, SystemCtor} from "@jsengine/engine/core";
import {ShopCustomerSystem} from "./customerSystem";
import {settleAuction} from "./fairAuction";
import {ShopSystem} from "./shopSystem";
import {ShopPhase, ShopState} from "../generated/config";

export class FairAuctionSystem extends ShopSystem {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopCustomerSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopState);
    }

    onUpdate(): void {
        if (this.world.resources.get(ShopState).phase === ShopPhase.Auction) settleAuction(this.world);
    }
}
