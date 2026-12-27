import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import type {Int} from "@jsengine/engine/scene";
import {UiEvents} from "@jsengine/engine/ui";
import type {UiEvent} from "@jsengine/engine/ui";
import {NO_AUGMENT_CHOICE} from "../player/shipComponents";

const NO_OFFER = "";
const NO_EVENTS: readonly UiEvent[] = [];

export class AugmentCardPresses {
    private _offer = NO_OFFER;
    private _pressedCard: Entity = NULL_ENTITY;

    public forget(): void {
        this._offer = NO_OFFER;
        this._pressedCard = NULL_ENTITY;
    }

    public clickedChoice(world: World, cards: readonly Entity[], offered: readonly Int[]): number {
        this.follow(offered.join());
        for (const event of world.resources.tryGet(UiEvents)?.events ?? NO_EVENTS) {
            if ((event.type !== "press" && event.type !== "click") || event.button !== PointerButton.Left) continue;
            const pressedCard = this._pressedCard;
            this._pressedCard = event.type === "press" ? event.target : NULL_ENTITY;
            if (event.type === "press" || event.target !== pressedCard) continue;
            const choice = cards.indexOf(pressedCard);
            if (choice !== NO_AUGMENT_CHOICE && choice < offered.length) return choice;
        }
        return NO_AUGMENT_CHOICE;
    }

    private follow(offer: string): void {
        if (offer === this._offer) return;
        this._offer = offer;
        this._pressedCard = NULL_ENTITY;
    }
}
