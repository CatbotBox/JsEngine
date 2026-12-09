import {describe, expect, test} from "../testing/harness";
import {Component, createSystems, NetworkRoles, System, World} from "../core";
import type {Entity} from "../core";
import {actionAxis} from "../input/actionAxis";
import {GamepadButton} from "../input/gamepadButton";
import {GAMEPAD_SYSTEMS} from "../input/gamepadSystems";
import {Input} from "../input/input";
import type {InputAction} from "../input/input";
import type {GamepadButtonEvent} from "../input/inputEvent";
import {inputMapOf} from "../input/inputMapDefinitions";
import {resolveInputActions} from "../input/inputActionResolution";
import type {ResolvedInputActions} from "../input/inputActionResolution";
import {Key} from "../input/key";
import {pressKey, releaseKey} from "../testing/keyPresses";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {LocalPosition} from "../translation/localPosition";
import {ACTION_HELD, ACTION_VALUE_STEPS, ActionInput, actionInputAxis, actionInputHeld, actionInputValue, quantizedActionValue, writeActionInputValue} from "./actionInput";
import {GhostOwner, NO_GHOST_OWNER} from "./ghostOwner";
import {NETWORK_SYSTEMS} from "./networkSystems";

const ACTIONS = {right: "right", left: "left", boost: "boost"} as const;
const RESOLVED_FIRST = {boost: "boost", left: "left"} as const;
const STEP_UNITS = 0.5;
const REMOTE_OWNER = 7;
const ORIGIN_UNITS = 0;
const PAD_VALUE = 0.5;
const QUANTIZED_PAD_STEPS = 128;
const NOT_HELD = false;
const OUT_OF_RANGE_ACTION = 9 as InputAction;
const SCRIPT_TICKS = 40;
const PRESS_RIGHT_TICK = 3;
const PRESS_LEFT_TICK = 8;
const RELEASE_RIGHT_TICK = 12;
const RELEASE_LEFT_TICK = 20;
const PRESS_BOTH_TICK = 25;
const RELEASE_BOTH_TICK = 31;
const NO_VALUE = 0;
const FULL_VALUE = 1;
const BELOW_RANGE = -0.25;
const ABOVE_RANGE = 2;
const LAST_STEP = ACTION_VALUE_STEPS;
const DRIVEN_TICKS = 4;
const HIGH_ACTION = 3 as InputAction;
const LOW_ACTION = 1 as InputAction;
const ACTIONS_UP_TO_HIGH_ACTION = 4;
const TAP_PROBE_TICKS = 3;
const HELD_PROBE_TICKS = 3;
const PAD_0 = 0;
const STANDARD_MAPPING = true;
const PAD_PRESSED = true;
const PAD_NOT_PRESSED = false;
const PAD_ACTIONS = {fire: "fire"} as const;

type Actions = ResolvedInputActions<typeof ACTIONS>;

class InputDriven extends Component {
}

class ActionMover extends System {
    private readonly movers = this.createEntityQuery([ActionInput, LocalPosition]);
    private actions: Actions | undefined;

    protected override onCreate(): void {
        this.actions = resolveInputActions(this.world, ACTIONS);
    }

    public onUpdate(): void {
        const actions = this.actions!;
        this.movers.stream({read: {input: ActionInput}, write: {position: LocalPosition}}).consume(({input, position}) => {
            position.x += actionInputAxis(input, actions.right, actions.left) * STEP_UNITS;
        });
    }
}

class InputMover extends System {
    private readonly movers = this.createEntityQuery([InputDriven, LocalPosition]);
    private actions: Actions | undefined;

    protected override onCreate(): void {
        this.actions = resolveInputActions(this.world, ACTIONS);
    }

    public onUpdate(): void {
        const actions = this.actions!, input = this.world.resources.get(Input);
        const step = actionAxis(input, actions.right, actions.left) * STEP_UNITS;
        this.movers.stream({read: {driven: InputDriven}, write: {position: LocalPosition}}).consume(({position}) => {
            position.x += step;
        });
    }
}

class OfflineWorld {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly local: Entity;
    public readonly reference: Entity;
    public readonly remote: Entity;
    public readonly unowned: Entity;
    public readonly actions: Actions;

    public constructor() {
        this.world.resources.insert(inputMapOf({right: {keys: [Key.D]}, left: {keys: [Key.A]}, boost: {keys: [Key.Space]}}));
        resolveInputActions(this.world, RESOLVED_FIRST);
        createSystems(this.world, [...NETWORK_SYSTEMS, ActionMover, InputMover], NetworkRoles.ClientAndServer);
        this.actions = resolveInputActions(this.world, ACTIONS);
        const entities = this.world.entityManager;
        this.local = entities.createEntity("Local", [new ActionInput(), new LocalPosition()]);
        this.reference = entities.createEntity("Reference", [new InputDriven(), new LocalPosition()]);
        this.remote = entities.createEntity("Remote", [new ActionInput(), new GhostOwner(REMOTE_OWNER), new LocalPosition()]);
        this.unowned = entities.createEntity("Unowned", [new ActionInput(), new GhostOwner(NO_GHOST_OWNER)]);
    }

    public xOf(entity: Entity): number {
        return this.world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.x;
    }

    public inputOf(entity: Entity): ActionInput {
        return this.world.entityManager.getComponent<ActionInput>(entity, ActionInput)!;
    }

    public script(tick: number): void {
        const world = this.world;
        if (tick === PRESS_RIGHT_TICK || tick === PRESS_BOTH_TICK) pressKey(world, Key.D);
        if (tick === PRESS_LEFT_TICK || tick === PRESS_BOTH_TICK) pressKey(world, Key.A);
        if (tick === RELEASE_RIGHT_TICK || tick === RELEASE_BOTH_TICK) releaseKey(world, Key.D);
        if (tick === RELEASE_LEFT_TICK || tick === RELEASE_BOTH_TICK) releaseKey(world, Key.A);
    }
}

function padButton(button: GamepadButton, pressed: boolean): GamepadButtonEvent {
    return {type: "gamepadButton", pad: PAD_0, button, pressed, value: pressed ? FULL_VALUE : NO_VALUE};
}

function heldAndValueOver(world: World, input: ActionInput, action: InputAction, ticks: number): [boolean, number][] {
    const seen: [boolean, number][] = [];
    for (let tick = 0; tick < ticks; tick++) {
        world.step();
        seen.push([actionInputHeld(input, action), actionInputValue(input, action)]);
    }
    return seen;
}

describe("ActionInput offline", () => {
    test("the engine fills ActionInput from Input, so a system reading it moves an entity exactly like one reading Input", () => {
        const offline = new OfflineWorld();
        const localXs: number[] = [], referenceXs: number[] = [];
        for (let tick = 1; tick <= SCRIPT_TICKS; tick++) {
            offline.script(tick);
            offline.world.step();
            localXs.push(offline.xOf(offline.local));
            referenceXs.push(offline.xOf(offline.reference));
        }
        expect(localXs).toEqual(referenceXs);
        expect(new Set(localXs).size > 2).toBe(true);
        expect(offline.xOf(offline.remote)).toBe(ORIGIN_UNITS);
        expect(Array.from(offline.inputOf(offline.remote).held)).toEqual([]);
        expect(Array.from(offline.inputOf(offline.unowned).held)).toEqual(Array.from(offline.inputOf(offline.local).held));
    });

    test("held bits and values follow the world's action handles, with values quantized to 1/255", () => {
        const offline = new OfflineWorld();
        const {world, actions} = offline;
        world.resources.get(Input).applyPadBindingState(actions.boost, NOT_HELD, PAD_VALUE);
        pressKey(world, Key.D);
        world.step();
        const input = offline.inputOf(offline.local);
        expect(input.held.length).toBe(world.resources.get(Input).actionCount);
        expect([actionInputHeld(input, actions.right), actionInputHeld(input, actions.left), actionInputHeld(input, actions.boost)]).toEqual([true, false, false]);
        expect(input.held[actions.right]).toBe(ACTION_HELD);
        expect(actionInputValue(input, actions.boost)).toBe(QUANTIZED_PAD_STEPS / ACTION_VALUE_STEPS);
        expect(world.resources.get(Input).actionValue(actions.boost)).toBe(PAD_VALUE);
        expect(actionInputAxis(input, actions.right, actions.boost)).toBe(FULL_VALUE - QUANTIZED_PAD_STEPS / ACTION_VALUE_STEPS);
        pressKey(world, Key.Space);
        world.step();
        expect([actionInputHeld(input, actions.boost), actionInputValue(input, actions.boost)]).toEqual([true, FULL_VALUE]);
    });

    test("an action outside the component reads as not held with value 0, and values quantize within 0..1", () => {
        const input = new ActionInput();
        expect([actionInputHeld(input, OUT_OF_RANGE_ACTION), actionInputValue(input, OUT_OF_RANGE_ACTION)]).toEqual([false, NO_VALUE]);
        expect([quantizedActionValue(Number.NaN), quantizedActionValue(BELOW_RANGE), quantizedActionValue(PAD_VALUE), quantizedActionValue(ABOVE_RANGE)])
            .toEqual([NO_VALUE, NO_VALUE, QUANTIZED_PAD_STEPS, LAST_STEP]);
    });

    test("game code drives another owner's ActionInput with writeActionInputValue, the engine leaves it alone and systems reading it act on it", () => {
        const offline = new OfflineWorld();
        const {world, actions} = offline, input = offline.inputOf(offline.remote);
        expect(writeActionInputValue(input, actions.right, FULL_VALUE)).toBe(true);
        expect(writeActionInputValue(input, actions.right, FULL_VALUE)).toBe(false);
        for (let tick = 0; tick < DRIVEN_TICKS; tick++) world.step();
        expect(offline.xOf(offline.remote)).toBe(DRIVEN_TICKS * STEP_UNITS);
        expect(offline.xOf(offline.local)).toBe(ORIGIN_UNITS);
        expect([actionInputHeld(input, actions.right), actionInputValue(input, actions.right)]).toEqual([true, FULL_VALUE]);
        expect(writeActionInputValue(input, actions.right, NO_VALUE)).toBe(true);
        expect([actionInputHeld(input, actions.right), actionInputValue(input, actions.right)]).toEqual([false, NO_VALUE]);
    });

    test("writeActionInputValue grows the component to the action, keeps earlier values and holds only a value above 0", () => {
        const input = new ActionInput();
        writeActionInputValue(input, LOW_ACTION, PAD_VALUE);
        writeActionInputValue(input, HIGH_ACTION, BELOW_RANGE);
        expect(input.held.length).toBe(ACTIONS_UP_TO_HIGH_ACTION);
        expect([actionInputHeld(input, LOW_ACTION), actionInputValue(input, LOW_ACTION)]).toEqual([true, QUANTIZED_PAD_STEPS / ACTION_VALUE_STEPS]);
        expect([actionInputHeld(input, HIGH_ACTION), actionInputValue(input, HIGH_ACTION)]).toEqual([false, NO_VALUE]);
    });

    test("a key pressed and released within one frame reads held at full value for exactly one tick", () => {
        const offline = new OfflineWorld();
        const {world, actions} = offline, input = offline.inputOf(offline.local);
        pressKey(world, Key.Space);
        releaseKey(world, Key.Space);
        expect(heldAndValueOver(world, input, actions.boost, TAP_PROBE_TICKS)).toEqual([[true, FULL_VALUE], [false, NO_VALUE], [false, NO_VALUE]]);
        expect(world.resources.get(Input).actionHeld(actions.boost)).toBe(false);
    });

    test("a held key reads held every tick until it is released", () => {
        const offline = new OfflineWorld();
        const {world, actions} = offline, input = offline.inputOf(offline.local);
        pressKey(world, Key.Space);
        expect(heldAndValueOver(world, input, actions.boost, HELD_PROBE_TICKS)).toEqual([[true, FULL_VALUE], [true, FULL_VALUE], [true, FULL_VALUE]]);
        releaseKey(world, Key.Space);
        expect(heldAndValueOver(world, input, actions.boost, TAP_PROBE_TICKS)).toEqual([[false, NO_VALUE], [false, NO_VALUE], [false, NO_VALUE]]);
    });

    test("a pad button pressed and released within one frame reads held at full value for exactly one tick", () => {
        const world = new World({platform: new MemoryPlatform()});
        world.resources.insert(inputMapOf({fire: {gamepadButtons: [GamepadButton.South]}}));
        createSystems(world, [...GAMEPAD_SYSTEMS, ...NETWORK_SYSTEMS], NetworkRoles.ClientAndServer);
        const actions = resolveInputActions(world, PAD_ACTIONS);
        const entity = world.entityManager.createEntity("Local", [new ActionInput()]);
        const input = world.entityManager.getComponent<ActionInput>(entity, ActionInput)!;
        const sink = world.resources.get(Input);
        sink.enqueue({type: "gamepadConnected", pad: PAD_0, id: "pad", standardMapping: STANDARD_MAPPING});
        world.step();
        sink.enqueue(padButton(GamepadButton.South, PAD_PRESSED));
        sink.enqueue(padButton(GamepadButton.South, PAD_NOT_PRESSED));
        expect(heldAndValueOver(world, input, actions.fire, TAP_PROBE_TICKS)).toEqual([[true, FULL_VALUE], [false, NO_VALUE], [false, NO_VALUE]]);
    });
});
