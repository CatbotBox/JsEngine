import {Resource} from "../core/resource";
import type {GamepadAxis} from "./gamepadAxis";
import type {GamepadButton} from "./gamepadButton";
import type {Key} from "./key";
import {POINTER_BUTTONS} from "./pointerButton";
import type {PointerButton} from "./pointerButton";
import {NO_MODIFIERS, PointerKind} from "./inputEvent";
import type {
    FocusChangeEvent,
    InputEvent,
    InputEventSink,
    KeyDownEvent,
    KeyUpEvent,
    Modifiers,
    PointerDownEvent,
    PointerPosition,
    PointerUpEvent,
} from "./inputEvent";
import type {GamepadAxisBinding, InputMap, InputMapAction, KeyChord} from "./inputMap";

declare const inputActionBrand: unique symbol;

export type InputAction = number & {readonly [inputActionBrand]: true};

const NO_BUTTONS = 0;
const NO_WHEEL_DELTA = 0;
const NO_ACTIONS: readonly InputAction[] = [];
const NO_PAD_VALUE = 0;
const FULL_ACTION_VALUE = 1;
const PAD_NOT_HELD = false;

interface CompiledAction {
    readonly name: string;
    readonly keys: readonly Key[];
    readonly chords: readonly KeyChord[];
    readonly chordsHeld: boolean[];
    readonly buttonMask: number;
    readonly gamepadButtons: readonly GamepadButton[];
    readonly gamepadAxes: readonly GamepadAxisBinding[];
    readonly taps: boolean;
}

class ActionTransitions {
    public readonly held: boolean[] = [];
    public readonly pressed: boolean[] = [];
    public readonly released: boolean[] = [];
}

type TransitionUpdate = (transitions: ActionTransitions, action: InputAction, held: boolean) => void;

function buttonBit(button: PointerButton): number {
    return 1 << button;
}

function chordModifiersHeld(chord: KeyChord, modifiers: Modifiers): boolean {
    return (!chord.ctrl || modifiers.ctrl) && (!chord.alt || modifiers.alt) && (!chord.shift || modifiers.shift) && (!chord.meta || modifiers.meta);
}

function chordMatchesKeyDown(chord: KeyChord, event: KeyDownEvent): boolean {
    return chord.key === event.key && chordModifiersHeld(chord, event);
}

function copiedChord(chord: KeyChord): KeyChord {
    return {key: chord.key, ctrl: chord.ctrl, alt: chord.alt, shift: chord.shift, meta: chord.meta};
}

function copiedGamepadAxisBinding(binding: GamepadAxisBinding): GamepadAxisBinding {
    return {axis: binding.axis, direction: binding.direction, threshold: binding.threshold};
}

function refreshTransition(transitions: ActionTransitions, action: InputAction, nowHeld: boolean): void {
    if (nowHeld === transitions.held[action]) return;
    transitions.held[action] = nowHeld;
    if (nowHeld) transitions.pressed[action] = true;
    else transitions.released[action] = true;
}

function resetTransition(transitions: ActionTransitions, action: InputAction, held: boolean): void {
    transitions.held[action] = held;
    transitions.pressed[action] = false;
    transitions.released[action] = false;
}

function clearFrameTransitions(transitions: ActionTransitions): void {
    transitions.pressed.fill(false);
    transitions.released.fill(false);
}

function buttonMaskOf(buttons: readonly PointerButton[]): number {
    let mask = NO_BUTTONS;
    for (const button of buttons) mask |= buttonBit(button);
    return mask;
}

function actionNamed(map: InputMap, name: string): InputMapAction {
    for (const action of map.actions) if (action.name === name) return action;
    const known = map.actions.map(action => JSON.stringify(action.name)).join(", ");
    throw new Error(`The InputMap has no action named "${name}"; add it to the input map (it has ${known.length > 0 ? known : "no actions"})`);
}

function requireUniqueActionNames(map: InputMap): void {
    const seen = new Set<string>();
    for (const action of map.actions) {
        if (seen.has(action.name)) throw new Error(`The InputMap lists the action "${action.name}" more than once`);
        seen.add(action.name);
    }
}

export class Input extends Resource implements InputEventSink {
    private queued: InputEvent[] = [];
    private spare: InputEvent[] = [];
    private readonly frameEvents: InputEvent[] = [];

    private readonly keysHeld = new Set<Key>();
    private readonly keysPressed = new Set<Key>();
    private readonly keysReleased = new Set<Key>();

    private buttonsHeld = NO_BUTTONS;
    private buttonsPressed = NO_BUTTONS;
    private buttonsReleased = NO_BUTTONS;
    private _pointerX = 0;
    private _pointerY = 0;
    private _wheelDelta = 0;
    private _focused = true;
    private _pointerClaimed = false;
    private _keyboardClaimed = false;
    private _tapped = false;
    private _tapClaimed = false;
    private readonly focusLossReleases = new Set<InputEvent>();
    private enqueued: (() => void) | undefined;

    private inputMap: InputMap | undefined;
    private boundActions: readonly InputMapAction[] | undefined;
    private readonly actionIds = new Map<string, InputAction>();
    private readonly compiledActions: CompiledAction[] = [];
    private readonly allSourceTransitions = new ActionTransitions();
    private readonly keyboardAndPadTransitions = new ActionTransitions();
    private readonly pointerAndPadTransitions = new ActionTransitions();
    private readonly padTransitions = new ActionTransitions();
    private readonly padActionsHeld: boolean[] = [];
    private readonly padActionValues: number[] = [];
    private readonly actionsByKey = new Map<Key, InputAction[]>();
    private readonly actionsByButton: InputAction[][] = POINTER_BUTTONS.map(() => []);

    public get events(): readonly InputEvent[] {
        return this.frameEvents;
    }

    public get pointerX(): number {
        return this._pointerX;
    }

    public get pointerY(): number {
        return this._pointerY;
    }

    public get wheelDelta(): number {
        return this._pointerClaimed ? NO_WHEEL_DELTA : this._wheelDelta;
    }

    public get focused(): boolean {
        return this._focused;
    }

    public get pointerClaimed(): boolean {
        return this._pointerClaimed;
    }

    public get keyboardClaimed(): boolean {
        return this._keyboardClaimed;
    }

    public claimPointer(): void {
        this._pointerClaimed = true;
    }

    public claimKeyboard(): void {
        this._keyboardClaimed = true;
    }

    public get tapped(): boolean {
        return this._tapped && !this._tapClaimed;
    }

    public claimTap(): void {
        this._tapClaimed = true;
    }

    public releasedByFocusLoss(event: InputEvent): boolean {
        return this.focusLossReleases.has(event);
    }

    public get holdsKeyOrButton(): boolean {
        return this.keysHeld.size > 0 || this.buttonsHeld !== NO_BUTTONS;
    }

    public onEnqueued(listener: (() => void) | undefined): void {
        this.enqueued = listener;
    }

    public enqueue(event: InputEvent): void {
        this.queued.push(event);
        this.enqueued?.();
    }

    public beginFrame(): void {
        this.clearFrame();
        const batch = this.queued;
        this.queued = this.spare;
        for (let i = 0; i < batch.length; i++) this.apply(batch[i]);
        batch.length = 0;
        this.spare = batch;
    }

    public keyHeld(key: Key): boolean {
        return !this._keyboardClaimed && this.keysHeld.has(key);
    }

    public keyPressed(key: Key): boolean {
        return !this._keyboardClaimed && this.keysPressed.has(key);
    }

    public keyReleased(key: Key): boolean {
        return !this._keyboardClaimed && this.keysReleased.has(key);
    }

    public buttonHeld(button: PointerButton): boolean {
        return !this._pointerClaimed && (this.buttonsHeld & buttonBit(button)) !== NO_BUTTONS;
    }

    public buttonPressed(button: PointerButton): boolean {
        return !this._pointerClaimed && (this.buttonsPressed & buttonBit(button)) !== NO_BUTTONS;
    }

    public buttonReleased(button: PointerButton): boolean {
        return !this._pointerClaimed && (this.buttonsReleased & buttonBit(button)) !== NO_BUTTONS;
    }

    public useInputMap(map: InputMap | undefined): void {
        if (map === undefined || (map === this.inputMap && map.actions === this.boundActions)) return;
        requireUniqueActionNames(map);
        this.inputMap = map;
        this.boundActions = map.actions;
        this.actionsByKey.clear();
        for (const actions of this.actionsByButton) actions.length = 0;
        for (const [name, action] of this.actionIds) this.compileAction(action, actionNamed(map, name));
    }

    public action(name: string): InputAction {
        const known = this.actionIds.get(name);
        if (known !== undefined) return known;
        const map = this.inputMap;
        if (map === undefined) {
            throw new Error(`Input has no InputMap to resolve the action "${name}" from; resolve actions with resolveInputActions(world, names) once an InputMap resource is loaded`);
        }
        const definition = actionNamed(map, name);
        const action = this.compiledActions.length as InputAction;
        this.actionIds.set(name, action);
        this.compileAction(action, definition);
        return action;
    }

    public get actionCount(): number {
        return this.compiledActions.length;
    }

    public actionHeld(action: InputAction): boolean {
        return this.unclaimedTransitions().held[this.requireAction(action)] === true;
    }

    public actionPressed(action: InputAction): boolean {
        return this.unclaimedTransitions().pressed[this.requireAction(action)] === true || (this.tapped && this.compiledActions[action].taps);
    }

    public actionReleased(action: InputAction): boolean {
        return this.unclaimedTransitions().released[this.requireAction(action)] === true;
    }

    public actionValue(action: InputAction): number {
        const compiled = this.compiledActions[this.requireAction(action)];
        if (!this._keyboardClaimed && this.computeKeyHeld(compiled)) return FULL_ACTION_VALUE;
        if (!this._pointerClaimed && this.computeButtonHeld(compiled)) return FULL_ACTION_VALUE;
        return this.padActionValues[action];
    }

    public actionName(action: InputAction): string {
        return this.compiledActions[this.requireAction(action)].name;
    }

    public actionGamepadButtons(action: InputAction): readonly GamepadButton[] {
        return this.compiledActions[this.requireAction(action)].gamepadButtons;
    }

    public actionGamepadAxes(action: InputAction): readonly GamepadAxisBinding[] {
        return this.compiledActions[this.requireAction(action)].gamepadAxes;
    }

    public applyPadBindingState(action: InputAction, held: boolean, value: number): void {
        this.padActionValues[this.requireAction(action)] = value;
        if (this.padActionsHeld[action] === held) return;
        this.padActionsHeld[action] = held;
        this.updateTransitions(action, refreshTransition);
    }

    public isActionEvent(event: InputEvent, action: InputAction): boolean {
        const compiled = this.compiledActions[this.requireAction(action)];
        switch (event.type) {
            case "keyDown":
                return compiled.keys.includes(event.key) || this.anyChordMatchesKeyDown(compiled, event);
            case "keyUp":
                return compiled.keys.includes(event.key) || this.anyChordUsesKey(compiled, event.key);
            case "pointerDown":
                return (compiled.buttonMask & buttonBit(event.button)) !== NO_BUTTONS || (compiled.taps && event.pointerKind === PointerKind.Touch);
            case "pointerUp":
                return (compiled.buttonMask & buttonBit(event.button)) !== NO_BUTTONS;
            case "gamepadButton":
                return compiled.gamepadButtons.includes(event.button);
            case "gamepadAxis":
                return this.anyGamepadAxisBindingUses(compiled, event.axis);
            default:
                return false;
        }
    }

    private unclaimedTransitions(): ActionTransitions {
        if (this._pointerClaimed && this._keyboardClaimed) return this.padTransitions;
        if (this._pointerClaimed) return this.keyboardAndPadTransitions;
        return this._keyboardClaimed ? this.pointerAndPadTransitions : this.allSourceTransitions;
    }

    private requireAction(action: InputAction): number {
        if (this.compiledActions[action] !== undefined) return action;
        throw new Error(`Unknown input action ${action}: resolve actions through this world's Input with resolveInputActions(world, names)`);
    }

    private compileAction(action: InputAction, definition: InputMapAction): void {
        const compiled: CompiledAction = {
            name: definition.name,
            keys: [...definition.keys],
            chords: definition.chords.map(copiedChord),
            chordsHeld: definition.chords.map(() => false),
            buttonMask: buttonMaskOf(definition.buttons),
            gamepadButtons: [...definition.gamepadButtons],
            gamepadAxes: definition.gamepadAxes.map(copiedGamepadAxisBinding),
            taps: definition.taps,
        };
        this.compiledActions[action] = compiled;
        for (const key of compiled.keys) this.listenToKey(key, action);
        for (const chord of compiled.chords) this.listenToKey(chord.key, action);
        for (const button of POINTER_BUTTONS) {
            if ((compiled.buttonMask & buttonBit(button)) !== NO_BUTTONS) this.actionsByButton[button].push(action);
        }
        if (this.padActionsHeld[action] === undefined) {
            this.padActionsHeld[action] = PAD_NOT_HELD;
            this.padActionValues[action] = NO_PAD_VALUE;
        }
        this.updateTransitions(action, resetTransition);
    }

    private updateTransitions(action: InputAction, update: TransitionUpdate): void {
        const compiled = this.compiledActions[action];
        const keyboard = this.computeKeyHeld(compiled);
        const pointer = this.computeButtonHeld(compiled);
        const pad = this.padActionsHeld[action];
        update(this.allSourceTransitions, action, keyboard || pointer || pad);
        update(this.keyboardAndPadTransitions, action, keyboard || pad);
        update(this.pointerAndPadTransitions, action, pointer || pad);
        update(this.padTransitions, action, pad);
    }

    private listenToKey(key: Key, action: InputAction): void {
        const listening = this.actionsByKey.get(key);
        if (listening === undefined) this.actionsByKey.set(key, [action]);
        else if (!listening.includes(action)) listening.push(action);
    }

    private actionsUsingKey(key: Key): readonly InputAction[] {
        return this.actionsByKey.get(key) ?? NO_ACTIONS;
    }

    private anyChordMatchesKeyDown(compiled: CompiledAction, event: KeyDownEvent): boolean {
        for (let i = 0; i < compiled.chords.length; i++) if (chordMatchesKeyDown(compiled.chords[i], event)) return true;
        return false;
    }

    private anyChordUsesKey(compiled: CompiledAction, key: Key): boolean {
        for (let i = 0; i < compiled.chords.length; i++) if (compiled.chords[i].key === key) return true;
        return false;
    }

    private anyGamepadAxisBindingUses(compiled: CompiledAction, axis: GamepadAxis): boolean {
        for (let i = 0; i < compiled.gamepadAxes.length; i++) if (compiled.gamepadAxes[i].axis === axis) return true;
        return false;
    }

    private computeButtonHeld(compiled: CompiledAction): boolean {
        return (compiled.buttonMask & this.buttonsHeld) !== NO_BUTTONS;
    }

    private computeKeyHeld(compiled: CompiledAction): boolean {
        for (let i = 0; i < compiled.keys.length; i++) if (this.keysHeld.has(compiled.keys[i])) return true;
        for (let i = 0; i < compiled.chordsHeld.length; i++) if (compiled.chordsHeld[i]) return true;
        return false;
    }

    private refreshActions(actions: readonly InputAction[]): void {
        for (let i = 0; i < actions.length; i++) this.updateTransitions(actions[i], refreshTransition);
    }

    private holdMatchingChords(actions: readonly InputAction[], event: KeyDownEvent): void {
        for (let i = 0; i < actions.length; i++) {
            const compiled = this.compiledActions[actions[i]];
            for (let c = 0; c < compiled.chords.length; c++) {
                if (chordMatchesKeyDown(compiled.chords[c], event)) compiled.chordsHeld[c] = true;
            }
        }
    }

    private releaseChordsOf(actions: readonly InputAction[], key: Key): void {
        for (let i = 0; i < actions.length; i++) {
            const compiled = this.compiledActions[actions[i]];
            for (let c = 0; c < compiled.chords.length; c++) {
                if (compiled.chords[c].key === key) compiled.chordsHeld[c] = false;
            }
        }
    }

    private clearFrame(): void {
        this.frameEvents.length = 0;
        this.keysPressed.clear();
        this.keysReleased.clear();
        this.buttonsPressed = NO_BUTTONS;
        this.buttonsReleased = NO_BUTTONS;
        this._wheelDelta = NO_WHEEL_DELTA;
        this._pointerClaimed = false;
        this._keyboardClaimed = false;
        this._tapped = false;
        this._tapClaimed = false;
        this.focusLossReleases.clear();
        clearFrameTransitions(this.allSourceTransitions);
        clearFrameTransitions(this.keyboardAndPadTransitions);
        clearFrameTransitions(this.pointerAndPadTransitions);
        clearFrameTransitions(this.padTransitions);
    }

    private apply(event: InputEvent): void {
        switch (event.type) {
            case "keyDown":
                this.applyKeyDown(event);
                break;
            case "keyUp":
                this.applyKeyUp(event);
                break;
            case "pointerDown":
                this.applyPointerDown(event);
                break;
            case "pointerUp":
                this.applyPointerUp(event);
                break;
            case "pointerMove":
                this.movePointer(event);
                this.frameEvents.push(event);
                break;
            case "wheel":
                this.movePointer(event);
                this._wheelDelta += event.delta;
                this.frameEvents.push(event);
                break;
            case "focus":
                this.applyFocus(event);
                break;
            case "text":
            case "windowState":
            case "screenWakeState":
            case "paste":
            case "clipboard":
            case "composition":
            case "gamepadConnected":
            case "gamepadDisconnected":
            case "gamepadButton":
            case "gamepadAxis":
                this.frameEvents.push(event);
                break;
        }
    }

    private applyKeyDown(event: KeyDownEvent): void {
        const repeat = this.keysHeld.has(event.key);
        if (!repeat) {
            this.keysHeld.add(event.key);
            this.keysPressed.add(event.key);
        }
        const actions = this.actionsUsingKey(event.key);
        this.holdMatchingChords(actions, event);
        this.refreshActions(actions);
        this.frameEvents.push(event.repeat === repeat ? event : {...event, repeat});
    }

    private applyKeyUp(event: KeyUpEvent): void {
        if (!this.keysHeld.has(event.key)) return;
        this.releaseKey(event.key);
        this.frameEvents.push(event);
    }

    private releaseKey(key: Key): void {
        this.keysHeld.delete(key);
        this.keysReleased.add(key);
        const actions = this.actionsUsingKey(key);
        this.releaseChordsOf(actions, key);
        this.refreshActions(actions);
    }

    private applyPointerDown(event: PointerDownEvent): void {
        this.movePointer(event);
        const bit = buttonBit(event.button);
        if ((this.buttonsHeld & bit) !== NO_BUTTONS) return;
        this.buttonsHeld |= bit;
        this.buttonsPressed |= bit;
        if (event.pointerKind === PointerKind.Touch) this._tapped = true;
        this.refreshActions(this.actionsByButton[event.button]);
        this.frameEvents.push(event);
    }

    private applyPointerUp(event: PointerUpEvent): void {
        this.movePointer(event);
        const bit = buttonBit(event.button);
        if ((this.buttonsHeld & bit) === NO_BUTTONS) return;
        this.releaseButton(event.button);
        this.frameEvents.push(event);
    }

    private releaseButton(button: PointerButton): void {
        const bit = buttonBit(button);
        this.buttonsHeld &= ~bit;
        this.buttonsReleased |= bit;
        this.refreshActions(this.actionsByButton[button]);
    }

    private movePointer(position: PointerPosition): void {
        this._pointerX = position.x;
        this._pointerY = position.y;
    }

    private applyFocus(event: FocusChangeEvent): void {
        if (event.focused === this._focused) return;
        if (!event.focused) this.releaseEverything();
        this._focused = event.focused;
        this.frameEvents.push(event);
    }

    private releaseEverything(): void {
        for (const key of [...this.keysHeld]) {
            this.releaseKey(key);
            this.pushFocusLossRelease({type: "keyUp", key, ...NO_MODIFIERS});
        }
        for (const button of POINTER_BUTTONS) {
            if ((this.buttonsHeld & buttonBit(button)) === NO_BUTTONS) continue;
            this.releaseButton(button);
            this.pushFocusLossRelease({type: "pointerUp", button, x: this._pointerX, y: this._pointerY, ...NO_MODIFIERS});
        }
    }

    private pushFocusLossRelease(event: InputEvent): void {
        this.focusLossReleases.add(event);
        this.frameEvents.push(event);
    }
}
