import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, NO_MODIFIERS, PointerButton, PointerKind} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {UI_INPUT_SYSTEMS, UiInteractable, UiLayout, UiSize, UiText} from "@jsengine/engine/ui";
import {NO_AUGMENT_CHOICE} from "../player/shipComponents";
import {AugmentCardPresses} from "./augmentCardPresses";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const CARD_COLUMNS = 20;
const CARD_ROWS = 10;
const CARD_COUNT = 3;
const HALF = 0.5;
const BELOW_CARDS_Y = 15;
const FIRST = 0;
const SECOND = 1;
const THIRD = 2;
const OFFER = [4, 7, 9];
const NEXT_OFFER = [4, 7, 8];
const TWO_CARD_OFFER = [4, 7];

type PointerEventType = "pointerDown" | "pointerUp";

function overCard(type: PointerEventType, card: number, pointerKind: PointerKind = PointerKind.Mouse, button: PointerButton = PointerButton.Left): InputEvent {
    return {type, button, x: (card + HALF) * CARD_COLUMNS, y: HALF, pointerKind, ...NO_MODIFIERS};
}

function belowCards(type: PointerEventType): InputEvent {
    return {type, button: PointerButton.Left, x: HALF * CARD_COLUMNS, y: BELOW_CARDS_Y, ...NO_MODIFIERS};
}

describe("AugmentCardPresses", () => {
    let world: World;
    let cards: Entity[];
    let presses: AugmentCardPresses;

    function choiceAfter(events: readonly InputEvent[], offered: readonly number[] = OFFER): number {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        world.step();
        return presses.clickedChoice(world, cards, offered);
    }

    function stepWhileClosed(events: readonly InputEvent[]): void {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        world.step();
        presses.forget();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, UI_INPUT_SYSTEMS);
        const entities = world.entityManager, camera = entities.createEntity("camera", [new Camera()]);
        Object.assign(entities.getComponent<ScreenSize>(camera, ScreenSize)!, {x: SCREEN_WIDTH, y: SCREEN_HEIGHT});
        const row = entities.createEntity("cards", [Object.assign(new UiLayout(), {direction: "row"})]);
        cards = Array.from({length: CARD_COUNT}, (_, card) => {
            const size = Object.assign(new UiSize(), {widthMode: "fixed", width: CARD_COLUMNS, heightMode: "fixed", height: CARD_ROWS});
            const entity = entities.createEntity(`card${card}`, [new Parent(row), new UiLayout(), size, Object.assign(new UiInteractable(), {press: true})]);
            entities.createEntity(`card${card}.name`, [new Parent(entity), Object.assign(new UiText(), {text: "SCATTERSHOT"})]);
            return entity;
        });
        presses = new AugmentCardPresses();
        world.step();
        world.step();
    });

    test("a press released on the same card picks that card, with mouse and finger, in one frame or over several", () => {
        for (const kind of [PointerKind.Mouse, PointerKind.Touch]) for (const card of [FIRST, SECOND, THIRD]) {
            expect(choiceAfter([overCard("pointerDown", card, kind), overCard("pointerUp", card, kind)])).toBe(card);
            expect(choiceAfter([overCard("pointerDown", card, kind)])).toBe(NO_AUGMENT_CHOICE);
            expect(choiceAfter([])).toBe(NO_AUGMENT_CHOICE);
            expect(choiceAfter([overCard("pointerUp", card, kind)])).toBe(card);
            expect(choiceAfter([])).toBe(NO_AUGMENT_CHOICE);
        }
    });

    test("a press that leaves its card, starts beside the cards or uses another button picks nothing", () => {
        expect(choiceAfter([overCard("pointerDown", FIRST), overCard("pointerUp", SECOND)])).toBe(NO_AUGMENT_CHOICE);
        expect(choiceAfter([overCard("pointerDown", FIRST), belowCards("pointerUp")])).toBe(NO_AUGMENT_CHOICE);
        expect(choiceAfter([belowCards("pointerDown"), overCard("pointerUp", FIRST)])).toBe(NO_AUGMENT_CHOICE);
        const right = PointerButton.Right, mouse = PointerKind.Mouse;
        expect(choiceAfter([overCard("pointerDown", FIRST, mouse, right), overCard("pointerUp", FIRST, mouse, right)])).toBe(NO_AUGMENT_CHOICE);
    });

    test("a press from before the choice opened picks nothing when it is released, and the next one does", () => {
        for (const kind of [PointerKind.Mouse, PointerKind.Touch]) {
            stepWhileClosed([overCard("pointerDown", SECOND, kind)]);
            expect(choiceAfter([])).toBe(NO_AUGMENT_CHOICE);
            expect(choiceAfter([overCard("pointerUp", SECOND, kind)])).toBe(NO_AUGMENT_CHOICE);
            expect(choiceAfter([overCard("pointerDown", SECOND, kind), overCard("pointerUp", SECOND, kind)])).toBe(SECOND);
        }
    });

    test("a press held while another offer replaces the cards picks nothing from the new one", () => {
        expect(choiceAfter([overCard("pointerDown", THIRD)])).toBe(NO_AUGMENT_CHOICE);
        expect(choiceAfter([], NEXT_OFFER)).toBe(NO_AUGMENT_CHOICE);
        expect(choiceAfter([overCard("pointerUp", THIRD)], NEXT_OFFER)).toBe(NO_AUGMENT_CHOICE);
        expect(choiceAfter([overCard("pointerDown", THIRD), overCard("pointerUp", THIRD)], NEXT_OFFER)).toBe(THIRD);
    });

    test("a card without an augment on offer picks nothing", () => {
        expect(choiceAfter([overCard("pointerDown", THIRD), overCard("pointerUp", THIRD)], TWO_CARD_OFFER)).toBe(NO_AUGMENT_CHOICE);
    });
});
