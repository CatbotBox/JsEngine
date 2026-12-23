import {ENTITIES_INCLUDING_DISABLED, NetworkRoles, System} from "../../core";
import type {Entity, SystemCtor} from "../../core";
import {quittingOffered} from "../../hostWindow/quitting";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {QuitOffer} from "./quitOffer";

const OFFER_ROWS = {read: {offer: QuitOffer}};

export class QuitOfferSystem extends System {
    private readonly _offers = this.createEntityQuery([QuitOffer]);
    private readonly _outdated: Entity[] = [];

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this._offers);
    }

    onUpdate(): void {
        const offered = quittingOffered(this.world), entityManager = this.world.entityManager;
        this._outdated.length = 0;
        this._offers.stream(OFFER_ROWS, ENTITIES_INCLUDING_DISABLED).consume(({entity, offer}) => {
            if (entityManager.isEnabled(entity) !== (offer.shownWhereOffered === offered)) this._outdated.push(entity);
        });
        for (const entity of this._outdated) entityManager.setEnabledState(entity, !entityManager.isEnabled(entity));
    }
}

export const QUIT_OFFER_SYSTEMS: readonly SystemCtor<System>[] = [QuitOfferSystem];
