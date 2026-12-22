import {Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityManager, EntityQuery, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import type {Input} from "@jsengine/engine/input";
import {formatHudText, UiEvents, UiText} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import type {MarbleConfig} from "../generated/config";
import type {ProjectInputActions} from "../generated/inputActions";
import {firstLevelOfSet, levelInSetSlot, NO_LEVEL} from "./levelSets";
import {LevelCell, LevelSetHeading, LevelSlot, MarbleMenuButton} from "./menuComponents";
import {actionSteps} from "./menus";
import {isLevelUnlocked} from "./progress";
import type {MarbleProgressData} from "./saveDocument";

const NO_TEXT = "";
const ONE_STEP = 1;
const FIRST_SLOT = 0;
const PREVIOUS_LEVEL = 1;
const WITH_DISABLED_ENTITIES = {includeDisabled: true, includeEntity: true} as const;
const NO_CLICKS: readonly UiClickEvent[] = [];
const SLOT_BUTTON_ROWS = {read: {slot: LevelSlot}, write: {button: MarbleMenuButton}};
const SLOT_CELL_ROWS = {read: {slot: LevelSlot}, write: {cell: LevelCell}};
const HEADING_ROWS = {write: {label: UiText}};

type SlotButtons = EntityQuery<[typeof LevelSlot, typeof MarbleMenuButton]>;
type SlotCells = EntityQuery<[typeof LevelSlot, typeof LevelCell]>;
type Headings = EntityQuery<[typeof LevelSetHeading, typeof UiText]>;

export function setHasUnlockedLevel(config: MarbleConfig, progress: MarbleProgressData, setIndex: number): boolean {
    const set = config.levelSets[setIndex];
    if (set === undefined) return false;
    for (let slot = FIRST_SLOT; slot < set.levelCount; slot++) {
        const levelIndex = levelInSetSlot(config, setIndex, slot);
        if (levelIndex !== NO_LEVEL && isLevelUnlocked(config, progress, levelIndex)) return true;
    }
    return false;
}

export function setLockedTextOf(config: MarbleConfig, setIndex: number): string {
    const set = config.levelSets[setIndex], level = config.levels[firstLevelOfSet(config, setIndex) - PREVIOUS_LEVEL];
    return set === undefined || level === undefined ? NO_TEXT : formatHudText(config.title.setLockedText, {level: level.name, set: set.name});
}

export class TitleLevelSets {
    private _config!: MarbleConfig;
    private _setIndex = NO_LEVEL;
    private _heading = NO_TEXT;
    private _entityManager!: EntityManager;
    private readonly _buttonsToToggle: Entity[] = [];

    public constructor(private readonly slotButtons: SlotButtons, private readonly slotCells: SlotCells, private readonly headings: Headings) {
    }

    public show(entityManager: EntityManager, config: MarbleConfig, setIndex: number): void {
        this._entityManager = entityManager;
        this._config = config;
        this._setIndex = setIndex;
        const set = config.levelSets[setIndex];
        this._heading = set === undefined ? NO_TEXT : formatHudText(config.title.setHeadingText, {name: set.name});
        this._buttonsToToggle.length = 0;
        this.slotButtons.stream(SLOT_BUTTON_ROWS, WITH_DISABLED_ENTITIES).consume(this.placeButton);
        for (const button of this._buttonsToToggle) entityManager.setEnabledState(button, !entityManager.isEnabled(button));
        this.slotCells.stream(SLOT_CELL_ROWS).consume(this.placeCell);
        this.headings.stream(HEADING_ROWS).consume(this.showHeading);
    }

    public stepsRequested(world: World, input: Input, actions: ProjectInputActions): number {
        let steps = actionSteps(world, input, actions.navigateRight) - actionSteps(world, input, actions.navigateLeft);
        const clicks = world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS, entities = world.entityManager;
        for (let i = 0; i < clicks.length; i++) {
            if (clicks[i].button === PointerButton.Left && entities.exists(clicks[i].target) && entities.hasComponent(clicks[i].target, LevelSetHeading)) steps += ONE_STEP;
        }
        return steps;
    }

    private readonly placeButton = ({entity, slot, button}: {entity: Entity; slot: Readonly<Pick<LevelSlot, "slot">>; button: MarbleMenuButton}): typeof Unchanged | undefined => {
        const levelIndex = levelInSetSlot(this._config, this._setIndex, slot.slot);
        if (this._entityManager.isEnabled(entity) !== (levelIndex !== NO_LEVEL)) this._buttonsToToggle.push(entity);
        if (button.levelIndex === levelIndex) return Unchanged;
        button.levelIndex = levelIndex;
        return undefined;
    };

    private readonly placeCell = ({slot, cell}: {slot: Readonly<Pick<LevelSlot, "slot">>; cell: LevelCell}): typeof Unchanged | undefined => {
        const levelIndex = levelInSetSlot(this._config, this._setIndex, slot.slot);
        if (cell.levelIndex === levelIndex) return Unchanged;
        cell.levelIndex = levelIndex;
        return undefined;
    };

    private readonly showHeading = ({label}: {label: UiText}): typeof Unchanged | undefined => {
        if (label.text === this._heading) return Unchanged;
        label.text = this._heading;
        return undefined;
    };
}
