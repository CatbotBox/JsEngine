import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {Input} from "../../input/input";
import type {InputAction} from "../../input/input";
import {resolveInputActions} from "../../input/inputActionResolution";
import type {ResolvedInputActions} from "../../input/inputActionResolution";
import {wrappedIndex} from "../../math/wrappedIndex";
import {NotSaved} from "../../scene/notSaved";
import {PrefabSpawner} from "../../scene/prefabSpawner";
import {requirePrefab} from "../../scene/requirePrefab";
import {Parent} from "../../translation/parent";
import {MENU_ACTION_NAMES} from "../../ui/gameMenu/gameMenu";
import {HeldDirections} from "../../ui/gameMenu/heldDirections";
import {MenuCue} from "../../ui/gameMenu/menuCues";
import {UiLayout} from "../../ui/node/uiLayout";
import {UiRect} from "../../ui/node/uiRect";
import {NOT_IN_TREE, UiTreeIndex} from "../../ui/node/uiTreeIndex";
import {writeUiText} from "../../ui/node/uiWrites";
import {NameMenuAction, NameMenuButton, NameMenuLetters, NO_CHARACTER} from "./nameMenuComponents";

const LETTER_PREFAB_FIELD = "NameMenuLetters.letterPrefab";
const LETTER_PREFAB_HOLDER = "the name menu's prefab";
const LETTER_ROWS: readonly (readonly string[])[] = [[..."ABCDEFGHIJ"], [..."KLMNOPQRST"], [..."UVWXYZ-."], [..."0123456789"]];
const ROW_WITH_WORDS = 2;
const WORDS: readonly NameMenuAction[] = [NameMenuAction.Space, NameMenuAction.Delete];
const NO_WORDS: readonly NameMenuAction[] = [];
const ROW_NAME = "nameMenuLetterRow";
const ROW_DIRECTION = "row";
const NOT_FOUND = -1;
const FORWARD = 1;
const BACKWARD = -1;
const STAY = 0;
const HALF = 0.5;
const HEARS_NO_KEYS = false;

const NAVIGATION_NAMES = {up: MENU_ACTION_NAMES.up, down: MENU_ACTION_NAMES.down, left: MENU_ACTION_NAMES.left, right: MENU_ACTION_NAMES.right} as const;

interface GridStep {
    readonly rows: number;
    readonly columns: number;
}

interface GridKey {
    readonly action: NameMenuAction;
    readonly character: string;
    readonly text: string;
}

function keysOf(letters: Readonly<NameMenuLetters>): GridKey[][] {
    return LETTER_ROWS.map((characters, row) => [
        ...characters.map(character => ({action: NameMenuAction.Letter, character, text: character})),
        ...(row === ROW_WITH_WORDS ? WORDS : NO_WORDS).map(action => ({action, character: NO_CHARACTER, text: action === NameMenuAction.Space ? letters.space : letters.delete})),
    ]);
}

function centreOf(world: World, entity: Entity): number {
    const tree = world.resources.get(UiTreeIndex), node = tree.indexOf(entity), rect = world.entityManager.getComponent<UiRect>(entity, UiRect);
    return rect === undefined || node === NOT_IN_TREE ? Number.POSITIVE_INFINITY : (rect.x + rect.width * HALF) * tree.scaleOf(node);
}

function nearestIn(world: World, row: readonly Entity[], entity: Entity): Entity {
    const centre = centreOf(world, entity), distanceOf = (other: Entity): number => Math.abs(centreOf(world, other) - centre);
    return row.reduce((nearest, other) => distanceOf(other) < distanceOf(nearest) ? other : nearest);
}

export class NameLetterGrid {
    private readonly _held = new HeldDirections();
    private _rows: readonly (readonly Entity[])[] = [];
    private _directions: ResolvedInputActions<typeof NAVIGATION_NAMES> | undefined;

    public fill(world: World, container: Entity, letters: Readonly<NameMenuLetters>): void {
        this._held.forgetPresses();
        this._rows = keysOf(letters).map(keys => {
            const row = world.entityManager.createEntity(ROW_NAME, [new Parent(container), Object.assign(new UiLayout(), {direction: ROW_DIRECTION, gap: letters.columnGap}), new NotSaved()]);
            return keys.map(key => this.spawnKey(world, row, letters, key));
        });
    }

    public neighbourWanted(world: World, focusedOrOutside: Entity, choices: readonly Entity[]): Entity | undefined {
        const step = this.stepOf(world);
        if (step === undefined) return undefined;
        const rows = [...this._rows, choices], rowIndex = rows.findIndex(row => row.includes(focusedOrOutside)), row = rows[rowIndex];
        if (rowIndex === NOT_FOUND) return NULL_ENTITY;
        if (step.columns !== STAY) return row[wrappedIndex(row.indexOf(focusedOrOutside) + step.columns, row.length)];
        const nextRow = rows[rowIndex + step.rows];
        return nextRow === undefined || nextRow.length === 0 ? focusedOrOutside : nearestIn(world, nextRow, focusedOrOutside);
    }

    private spawnKey(world: World, row: Entity, letters: Readonly<NameMenuLetters>, {action, character, text}: GridKey): Entity {
        const entityManager = world.entityManager, prefab = requirePrefab(letters.letterPrefab, LETTER_PREFAB_FIELD, LETTER_PREFAB_HOLDER);
        const spawned = world.resources.get(PrefabSpawner).spawn(entityManager, prefab), button = spawned.entities.find(entity => entityManager.hasComponent(entity, NameMenuButton));
        if (button === undefined) throw new Error(`The letter prefab "${prefab.sourcePath}" needs a NameMenuButton on the button that types the letter`);
        entityManager.addComponent(spawned.root, new Parent(row));
        entityManager.setComponent(button, Object.assign(new NameMenuButton(), {action, character, cue: MenuCue.None}));
        writeUiText(world, button, text);
        return button;
    }

    private stepOf(world: World): GridStep | undefined {
        const input = world.resources.get(Input), {up, down, left, right} = this._directions ??= resolveInputActions(world, NAVIGATION_NAMES);
        const isPressed = (direction: InputAction): boolean => input.actionPressed(direction);
        this._held.follow(world, [up, down, left, right], isPressed);
        const goes = (direction: InputAction): boolean => isPressed(direction) || this._held.repeats(world, direction, HEARS_NO_KEYS);
        if (goes(right)) return {rows: STAY, columns: FORWARD};
        if (goes(left)) return {rows: STAY, columns: BACKWARD};
        if (goes(down)) return {rows: FORWARD, columns: STAY};
        return goes(up) ? {rows: BACKWARD, columns: STAY} : undefined;
    }
}
