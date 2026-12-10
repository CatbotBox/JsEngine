import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, EntityQuery, World} from "@jsengine/engine/core";
import {actionStepWithoutKeyDown, PointerButton} from "@jsengine/engine/input";
import type {Input, InputAction} from "@jsengine/engine/input";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {Children, Parent} from "@jsengine/engine/translation";
import {NOT_IN_TREE, UiEvents, UiFocus, UiInteractable, UiRect, UiTreeIndex} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import type {ProjectInputActions} from "../generated/inputActions";
import {NO_LEVEL} from "./levelSets";
import {MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {MenuSound, playMenuSound} from "./menuSounds";

export const MenuStep = {
    Next: 1,
    Previous: -1,
} as const;

export type MenuStep = typeof MenuStep[keyof typeof MenuStep];

const ANY_LEVEL = -1;
const NO_STEPS = 0;
const ONE_STEP = 1;

const NO_CLICKS: readonly UiClickEvent[] = [];
const NO_ENTITIES: readonly Entity[] = [];
const NOT_FOUND = -1;
const FIRST_BUTTON = 0;
const FIRST_NODE = 0;
const FIRST_CHILD_RANK = 0;
const NEXT_CHILD_RANK = 1;
const BUTTON_ROWS = {read: {button: MarbleMenuButton}};
const WITH_ENTITIES = {includeEntity: true} as const;

export function enabledMenuButtonOf(world: World, entity: Entity): MarbleMenuButton | undefined {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity)) return undefined;
    const button = entityManager.getComponent<MarbleMenuButton>(entity, MarbleMenuButton);
    if (button === undefined) return undefined;
    return entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === true ? undefined : button;
}

export function chosenMenuEntity(world: World, input: Input, confirm: InputAction): Entity {
    const clicks = world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS;
    for (let i = 0; i < clicks.length; i++) {
        if (clicks[i].button !== PointerButton.Left) continue;
        if (enabledMenuButtonOf(world, clicks[i].target) !== undefined) return clicks[i].target;
    }
    const focused = world.resources.getOrCreate(UiFocus).focused;
    return input.actionPressed(confirm) && enabledMenuButtonOf(world, focused) !== undefined ? focused : NULL_ENTITY;
}

export function chosenMenuButton(world: World, input: Input, confirm: InputAction): MarbleMenuButton | undefined {
    return enabledMenuButtonOf(world, chosenMenuEntity(world, input, confirm));
}

export function actionSteps(world: World, input: Input, action: InputAction): number {
    let steps = actionStepWithoutKeyDown(world, action) ? ONE_STEP : NO_STEPS;
    if (input.keyboardClaimed) return steps;
    const events = input.events;
    for (let i = 0; i < events.length; i++) {
        if (events[i].type === "keyDown" && input.isActionEvent(events[i], action)) steps++;
    }
    return steps;
}

export function backPressed(input: Input, actions: ProjectInputActions): boolean {
    return input.actionPressed(actions.pause) || input.actionPressed(actions.menuBack) || input.actionPressed(actions.quitFromTitle);
}

export function moveMenuFocus(world: World, menuRoot: Entity, step: MenuStep, order: Entity[]): boolean {
    const tree = world.resources.tryGet(UiTreeIndex);
    const menuNode = tree?.indexOf(menuRoot) ?? NOT_IN_TREE;
    if (tree === undefined || menuNode === NOT_IN_TREE) return false;
    order.length = 0;
    for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
        if (enabledMenuButtonOf(world, tree.entities[node]) !== undefined) order.push(tree.entities[node]);
    }
    if (order.length === 0) return false;
    const focus = world.resources.getOrCreate(UiFocus);
    const current = order.indexOf(focus.focused);
    const next = current === NOT_FOUND ? (step === MenuStep.Next ? FIRST_BUTTON : order.length - 1) : (current + step + order.length) % order.length;
    if (order[next] === focus.focused) return false;
    focus.focus(order[next]);
    return true;
}

export function navigateMenu(world: World, menuRoot: Entity, step: MenuStep, order: Entity[]): void {
    if (moveMenuFocus(world, menuRoot, step, order)) playMenuSound(world, MenuSound.Move);
}

function isBlankLevelSlot(button: MarbleMenuButton): boolean {
    return button.action === MarbleMenuAction.StartLevel && button.levelIndex === NO_LEVEL;
}

function lockedMenuButtonAt(world: World, tree: UiTreeIndex, x: number, y: number): boolean {
    const entityManager = world.entityManager;
    for (let node = FIRST_NODE; node < tree.count; node++) {
        const entity = tree.entities[node];
        const button = entityManager.getComponent<MarbleMenuButton>(entity, MarbleMenuButton);
        if (button === undefined || isBlankLevelSlot(button) || entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled !== true) continue;
        const rect = entityManager.getComponent<UiRect>(entity, UiRect), scale = tree.rootScaleOf(node);
        if (rect === undefined) continue;
        const left = rect.x * scale, top = rect.y * scale;
        if (x >= left && x < left + rect.width * scale && y >= top && y < top + rect.height * scale) return true;
    }
    return false;
}

export function pressedLockedMenuButton(world: World, input: Input): boolean {
    const tree = world.resources.tryGet(UiTreeIndex), events = input.events;
    if (tree === undefined) return false;
    for (let i = 0; i < events.length; i++) {
        const event = events[i];
        if (event.type === "pointerDown" && event.button === PointerButton.Left && lockedMenuButtonAt(world, tree, event.x, event.y)) return true;
    }
    return false;
}

export class MenuButtonFinder<IncSpec extends readonly ComponentCtor<Component>[]> {
    private _found: Entity = NULL_ENTITY;
    private _action: MarbleMenuAction | undefined;
    private _levelIndex = ANY_LEVEL;

    public constructor(private readonly buttons: EntityQuery<IncSpec>) {
    }

    private find(action: MarbleMenuAction, levelIndex: number): Entity {
        this._found = NULL_ENTITY;
        this._action = action;
        this._levelIndex = levelIndex;
        this.buttons.stream(BUTTON_ROWS, WITH_ENTITIES).consume(({entity, button}) => {
            const levelMatches = this._levelIndex === ANY_LEVEL || button.levelIndex === this._levelIndex;
            if (button.action === this._action && levelMatches) this._found = entity;
        });
        return this._found;
    }

    public focus(world: World, action: MarbleMenuAction, levelIndex: number = ANY_LEVEL): boolean {
        const tree = world.resources.tryGet(UiTreeIndex), button = this.find(action, levelIndex);
        if (tree === undefined || button === NULL_ENTITY || tree.indexOf(button) === NOT_IN_TREE) return false;
        if (enabledMenuButtonOf(world, button) === undefined) return false;
        world.resources.getOrCreate(UiFocus).focus(button);
        return true;
    }
}

function orderMenuChildren(world: World, menuEntities: readonly Entity[]): boolean {
    const entityManager = world.entityManager, ranks = new Map<Entity, number>();
    for (const entity of menuEntities) {
        if (!entityManager.exists(entity)) return false;
        const parent = entityManager.getComponent<Parent>(entity, Parent)?.entity;
        if (parent === undefined) continue;
        const children = entityManager.getComponent<Children>(parent, Children);
        if (children === undefined) return false;
        const rank = ranks.get(parent) ?? FIRST_CHILD_RANK;
        if (children.indexOf(entity) !== rank) children.insertChild(entity, rank);
        ranks.set(parent, rank + NEXT_CHILD_RANK);
    }
    return true;
}

export class SpawnedMenu {
    private _root: Entity = NULL_ENTITY;
    private _entities: readonly Entity[] = NO_ENTITIES;
    private _childOrderPending = false;

    public get isOpen(): boolean {
        return this._root !== NULL_ENTITY;
    }

    public get root(): Entity {
        return this._root;
    }

    public get entities(): readonly Entity[] {
        return this._entities;
    }

    public open(world: World, prefab: PrefabAsset): void {
        const spawned = world.resources.get(PrefabSpawner).spawn(commandBufferOf(world), prefab);
        this._root = spawned.root;
        this._entities = spawned.entities;
        this._childOrderPending = true;
    }

    public settle(world: World): boolean {
        if (this._childOrderPending && orderMenuChildren(world, this._entities)) this._childOrderPending = false;
        return !this._childOrderPending;
    }

    public close(world: World): void {
        const buffer = commandBufferOf(world), entityManager = world.entityManager;
        for (const entity of this._entities) {
            if (entityManager.exists(entity)) buffer.destroyEntity(entity);
        }
        this._entities = NO_ENTITIES;
        this._root = NULL_ENTITY;
        this._childOrderPending = false;
    }
}
