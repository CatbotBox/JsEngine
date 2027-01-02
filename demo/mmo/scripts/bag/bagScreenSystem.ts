import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, TouchControls} from "@jsengine/engine/input";
import {askToMoveItems, isEmptyPlace, ItemAnswers, itemKindsOf, ItemPart, Items} from "@jsengine/engine/items";
import type {ItemKinds} from "@jsengine/engine/items";
import {GhostOwner, NetworkClient} from "@jsengine/engine/network";
import {requirePrefab, SpawnedPiece} from "@jsengine/engine/scene";
import {UiBox, UiEvents, UiImage, UiText, writeUiText} from "@jsengine/engine/ui";
import {UiToast} from "@jsengine/engine/ui/notice";
import {projectInputActionsOf} from "../../generated/inputActions";
import type {ProjectInputActions} from "../../generated/inputActions";
import {ScreensConfig} from "../../generated/resources";
import type {BagTexts} from "../../generated/resources";
import {belongingsOf} from "../belongings/ownBelongings";
import type {Belongings} from "../crafting/tools";
import {Worker} from "../jobs/jobComponents";
import {ownWorkerIn} from "../jobs/look/ownWorker";
import {openScreenOf, pressedInScreen} from "../screens/openScreen";
import {ScreenName} from "../screens/screenNames";
import {playsAlone} from "../session";
import {BagAction, BagButton, BagCell, BagCellPart, BagLine, BagText} from "./bagComponents";
import {chosenStack, nextChoice, ScreenStep, wornPlaceFor} from "./bagChoice";
import type {BagChoice} from "./bagChoice";
import {aboutItem, itemName, weightText} from "./bagTexts";
import {THROW_AWAY} from "./throwAway";

const SCREENS_CONFIG_FILE = "assets/screens.asset.json";
const BAG_PREFAB_FIELD = "ScreensConfig.bagPrefab";
const BAG_PIECE = "mmo.bag";
const CELL_ROWS = {read: {cell: BagCell}};
const LINE_ROWS = {read: {line: BagLine}};
const BUTTON_ROWS = {read: {button: BagButton}};
const WITH_ENTITIES = {includeEntity: true} as const;
const FIRST_CHOICE: BagChoice = {isWorn: false, place: 0};
const NO_TEXT = "";
const ONE = 1;
const SHOWN = 1;
const HIDDEN = 0;
const NOTHING_ANSWERED = 0;
const NOT_ASKED = false;

function isSame(a: BagChoice, b: BagChoice): boolean {
    return a.isWorn === b.isWorn && a.place === b.place;
}

export class BagScreenSystem extends System {
    private readonly _workers = this.createEntityQuery([Worker, GhostOwner]);
    private readonly _cells = this.createEntityQuery([BagCell]);
    private readonly _lines = this.createEntityQuery([BagLine]);
    private readonly _buttons = this.createEntityQuery([BagButton]);
    private readonly _screen = new SpawnedPiece(this, BAG_PIECE);
    private _choice = FIRST_CHOICE;
    private _wasAskedToThrow = NOT_ASKED;
    private _answersSeen = NOTHING_ANSWERED;
    private _actions!: ProjectInputActions;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(ScreensConfig);
        this.requireAnyForUpdate(this._workers);
        this._actions = projectInputActionsOf(this.world);
    }

    public onUpdate(): void {
        const {resources} = this.world, config = resources.get(ScreensConfig), input = resources.get(Input), screen = openScreenOf(this.world), own = ownWorkerIn(this.world, this._workers), belongings = belongingsOf(this.world, own);
        if (!this._screen.exists) this._screen.spawn(requirePrefab(config.bagPrefab, BAG_PREFAB_FIELD, SCREENS_CONFIG_FILE));
        this.tellAnswers();
        if (pressedInScreen(input, this._actions.bag)) screen.toggle(ScreenName.Bag);
        else if (screen.is(ScreenName.Bag) && pressedInScreen(input, this._actions.back)) screen.close();
        this._screen.show(screen.is(ScreenName.Bag));
        this.makeRoom(screen.is(ScreenName.Bag));
        if (!screen.is(ScreenName.Bag) || belongings === undefined) return;
        this.choose(input, belongings);
        this.act(input, own, belongings);
        this.draw(belongings, itemKindsOf(this.world), config.bag);
    }

    private makeRoom(isOpen: boolean): void {
        const controls = this.world.resources.tryGet(TouchControls);
        if (controls === undefined || controls.concealed === isOpen) return;
        if (isOpen) controls.conceal();
        else controls.reveal();
    }

    private tellAnswers(): void {
        const answers = this.world.resources.tryGet(ItemAnswers);
        if (answers === undefined || answers.answered === this._answersSeen) return;
        this._answersSeen = answers.answered;
        if (answers.refusal !== undefined) UiToast.show(this.world, answers.refusal.text);
    }

    private choose(input: Input, {bag}: Belongings): void {
        const {navigateLeft, navigateRight, navigateUp, navigateDown} = this._actions, before = this._choice;
        for (const [action, step] of [[navigateLeft, ScreenStep.Left], [navigateRight, ScreenStep.Right], [navigateUp, ScreenStep.Up], [navigateDown, ScreenStep.Down]] as const) {
            if (pressedInScreen(input, action)) this._choice = nextChoice(this._choice, step, bag.placeCount);
        }
        if (!isSame(before, this._choice)) this._wasAskedToThrow = NOT_ASKED;
    }

    private act(input: Input, own: Entity, belongings: Belongings): void {
        const {use, throwAway} = this._actions, clicked = this.clickedCell(), pressed = this.clickedButton(), isAgain = clicked !== undefined && isSame(clicked, this._choice);
        if (clicked !== undefined && !isAgain) {
            this._choice = clicked;
            this._wasAskedToThrow = NOT_ASKED;
        }
        if (pressed === BagAction.Close) openScreenOf(this.world).close();
        else if (pressed === BagAction.Job) openScreenOf(this.world).toggle(ScreenName.Job);
        else if (pressed === BagAction.Use || isAgain || pressedInScreen(input, use)) this.putOnOrOff(own, belongings);
        else if (pressed === BagAction.Throw || pressedInScreen(input, throwAway)) this.throwAway(belongings);
    }

    private clickedCell(): BagChoice | undefined {
        const events = this.world.resources.tryGet(UiEvents);
        let clicked: BagChoice | undefined;
        this._cells.stream(CELL_ROWS, WITH_ENTITIES).consume(({entity, cell: {part, isWorn, place}}) => {
            if (part === BagCellPart.Box && events?.clicked(entity) === true) clicked = {isWorn, place};
        });
        return clicked;
    }

    private clickedButton(): BagAction | undefined {
        const events = this.world.resources.tryGet(UiEvents);
        let clicked: BagAction | undefined;
        this._buttons.stream(BUTTON_ROWS, WITH_ENTITIES).consume(({entity, button: {action}}) => {
            if (events?.clicked(entity) === true) clicked = action;
        });
        return clicked;
    }

    private putOnOrOff(own: Entity, belongings: Belongings): void {
        const {isWorn, place} = this._choice, stack = chosenStack(belongings, this._choice);
        if (isEmptyPlace(stack)) return;
        if (isWorn) {
            askToMoveItems(this.world, {from: own, fromPart: ItemPart.Worn, place, to: own});
            return;
        }
        const toPlace = wornPlaceFor(belongings, itemKindsOf(this.world), stack);
        if (toPlace !== undefined) askToMoveItems(this.world, {from: own, place, to: own, toPart: ItemPart.Worn, toPlace});
    }

    private throwAway(belongings: Belongings): void {
        const {isWorn, place} = this._choice, stack = chosenStack(belongings, this._choice);
        if (isWorn || isEmptyPlace(stack)) return;
        const isSure = this._wasAskedToThrow;
        this._wasAskedToThrow = !isSure;
        if (!isSure) return;
        if (playsAlone(this.world)) this.world.resources.tryGet(Items)?.useUpAt(belongings.bag, place, stack.count);
        else this.world.resources.get(NetworkClient).send(THROW_AWAY, {place});
    }

    private draw(belongings: Belongings, kinds: ItemKinds, texts: BagTexts): void {
        const entities = this.entityManager, chosen = chosenStack(belongings, this._choice);
        this._cells.stream(CELL_ROWS, WITH_ENTITIES).consume(({entity, cell: {part, isWorn, place}}) => {
            const stack = chosenStack(belongings, {isWorn, place}), kind = kinds.kindOf(stack.kind), isEmpty = isEmptyPlace(stack);
            switch (part) {
                case BagCellPart.Box: {
                    const box = entities.getComponent<UiBox>(entity, UiBox), color = isSame(this._choice, {isWorn, place}) ? texts.chosenColor : texts.cellColor;
                    if (box !== undefined && box.background !== color) box.background = color;
                    return;
                }
                case BagCellPart.Picture: {
                    const picture = entities.getComponent<UiImage>(entity, UiImage);
                    if (picture === undefined) return;
                    if (!isEmpty && picture.image !== kind?.picture) picture.image = kind?.picture;
                    const opacity = isEmpty ? HIDDEN : SHOWN;
                    if (picture.opacity !== opacity) picture.opacity = opacity;
                    return;
                }
                case BagCellPart.Count:
                    writeUiText(this.world, entity, isEmpty ? isWorn ? texts.emptyPlaces[place] : NO_TEXT : stack.count > ONE ? String(stack.count) : kind !== undefined && kind.uses > 0 ? `${Math.ceil(stack.usesLeft / kind.uses * texts.whole)}%` : NO_TEXT);
            }
        });
        const lines: Readonly<Record<BagText, string>> = {[BagText.Weight]: weightText(belongings, kinds, texts), [BagText.Name]: isEmptyPlace(chosen) ? texts.empty : itemName(kinds, chosen), [BagText.About]: aboutItem(kinds, chosen, texts)};
        this._lines.stream(LINE_ROWS, WITH_ENTITIES).consume(({entity, line: {text}}) => writeUiText(this.world, entity, lines[text]));
        const canWear = !isEmptyPlace(chosen) && (this._choice.isWorn || wornPlaceFor(belongings, kinds, chosen) !== undefined), canThrow = !isEmptyPlace(chosen) && !this._choice.isWorn;
        const words: Readonly<Record<BagAction, string>> = {[BagAction.Use]: this._choice.isWorn ? texts.takeOff : texts.putOn, [BagAction.Throw]: this._wasAskedToThrow ? texts.sure : texts.throwAway, [BagAction.Job]: texts.job, [BagAction.Close]: texts.close};
        this._buttons.stream(BUTTON_ROWS, WITH_ENTITIES).consume(({entity, button: {action}}) => {
            const isOff = action === BagAction.Use && !canWear || action === BagAction.Throw && !canThrow;
            writeUiText(this.world, entity, words[action]);
            const label = entities.getComponent<UiText>(entity, UiText), color = isOff ? texts.offColor : texts.onColor;
            if (label !== undefined && label.foreground !== color) label.foreground = color;
        });
    }
}
