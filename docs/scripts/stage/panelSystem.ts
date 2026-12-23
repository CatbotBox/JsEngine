import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input, InputMap, Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HostedProjects} from "@jsengine/engine/hostedWorlds";
import {UiEvents, UiFocus, UiInteractable, UiSize, UiState, UiText} from "@jsengine/engine/ui";
import {Ink} from "../look/ink";
import {screenRectOf} from "../look/screenRect";
import {writeInto} from "../look/writeInto";
import {TouchScroll} from "../page/touchScroll";
import {ReaderSystem} from "../shell/readerSystem";
import {setShown} from "../shell/shellSize";
import {DirectionButton} from "./components";
import {partOfRange, valueText} from "./exampleControl";
import type {ControlValue} from "./exampleControl";
import {ENABLED_ENTITIES} from "./exampleRun";
import type {ReadyControl, StageExample} from "./stageExample";
import {NO_WORD, stageOf} from "./stage";
import type {Stage} from "./stage";
import {DIRECTION_ACTIONS, PAUSE, PLAY} from "./stagePanel";
import type {ControlNodes, StagePanel} from "./stagePanel";
import type {StageSlider} from "./stageSlider";
import type {StageSlot} from "./stageSlot";
import {CLICK_MESSAGE, countMessage, KEYS_MESSAGE, LOADING_MESSAGE, PAUSED_MESSAGE, problemMessage, TOUCH_MESSAGE} from "./stageTexts";
import {ReaderWordSystem} from "./wordSystem";

const MS_BEFORE_LOADING_IS_SAID = 400;
const TAKES_SLIDER_COLUMNS = 0.8;
const NOT_READY_TEXT = "";
const USABLE_INK = "link";
const NO_DIRECTION = "";

interface SliderGrip {
    readonly slider: StageSlider;
    readonly pressedX: number;
    readonly isByTouch: boolean;
    isHeld: boolean;
}

interface Message {
    readonly text: string;
    readonly ink: string;
    readonly isUrgent: boolean;
}

export class ReaderPanelSystem extends ReaderSystem {
    private readonly _directions = this.createEntityQuery([DirectionButton, UiState]);
    private _grip: SliderGrip | undefined;
    private _heldKey: Key | undefined;
    private _loadingMs = 0;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [ReaderWordSystem];
    }

    onUpdate(): void {
        const stage = stageOf(this.world), {slot} = stage;
        if (slot === undefined) return;
        const {example, panel} = slot;
        this.takePointer(example, panel);
        this.takeKeys(example, panel);
        this.holdDirection(example);
        const isUsable = this.world.resources.tryGet(HostedProjects) !== undefined;
        setShown(this.world, panel.entity, isUsable);
        if (!isUsable) return;
        this.showTime(example, panel);
        this.showMessage(stage, slot);
        for (const nodes of panel.controls) this.showControl(example, nodes);
    }

    private showTime({isPaused, isSlow, running}: StageExample, {pauseOrPlay, step, slow}: StagePanel): void {
        const {world} = this, isStopped = running === undefined, cannotStep = isStopped || !isPaused;
        writeInto(world, pauseOrPlay.label, UiText, {text: isPaused ? PLAY : PAUSE});
        this.showUsable(pauseOrPlay.entity, pauseOrPlay.label, !isStopped);
        this.showUsable(step.entity, step.label, !cannotStep);
        this.showUsable(slow.entity, slow.label, !isStopped, isSlow ? "accent" : USABLE_INK);
        writeInto(world, slow.entity, Ink, {fill: isSlow ? "line" : "raised"});
    }

    private showUsable(button: Entity, label: Entity, isUsable: boolean, ink = USABLE_INK): void {
        writeInto(this.world, button, UiInteractable, {disabled: !isUsable});
        writeInto(this.world, label, Ink, {text: isUsable ? ink : "quiet"});
    }

    private showMessage(stage: Stage, slot: StageSlot): void {
        const {world} = this, {panel, example} = slot, {isTouched} = panel.measures.room;
        const message = this.messageOf(stage, slot, isTouched), canGoBack = stage.textPosition !== undefined && message.isUrgent;
        const showsDirections = isTouched && !message.isUrgent && this.takesDirections(example);
        setShown(world, panel.message, !showsDirections);
        setShown(world, panel.directions, showsDirections);
        setShown(world, panel.backToText, canGoBack);
        writeInto(world, panel.message, UiText, {text: message.text});
        writeInto(world, panel.message, Ink, {text: message.ink});
        writeInto(world, panel.message, UiSize, {width: canGoBack ? panel.messageColumns.besideButton : panel.messageColumns.alone});
    }

    private messageOf({word}: Stage, {example, hasKeys}: StageSlot, isTouched: boolean): Message {
        const {problem, running, isPaused} = example, type = running?.registry?.byName(word)?.ctor;
        this._loadingMs = running === undefined ? this._loadingMs + this.world.time.deltaTimeMs : 0;
        if (problem !== undefined) return {text: problemMessage(problem), ink: "accent", isUrgent: true};
        if (running === undefined && this._loadingMs > MS_BEFORE_LOADING_IS_SAID) return {text: LOADING_MESSAGE, ink: "quiet", isUrgent: false};
        if (word !== NO_WORD && running !== undefined && type !== undefined) {
            return {text: countMessage(running.entitiesWith(type, ENABLED_ENTITIES).length, word), ink: "accent", isUrgent: true};
        }
        if (isPaused) return {text: PAUSED_MESSAGE, ink: "quiet", isUrgent: false};
        if (hasKeys) return {text: isTouched ? "" : KEYS_MESSAGE, ink: "text", isUrgent: false};
        return {text: isTouched ? TOUCH_MESSAGE : CLICK_MESSAGE, ink: "quiet", isUrgent: false};
    }

    private takesDirections({running}: StageExample): boolean {
        const actions = running?.child.resources.tryGet(InputMap)?.actions;
        return actions !== undefined && DIRECTION_ACTIONS.every(wanted => actions.some(({name}) => name === wanted));
    }

    private showControl(example: StageExample, {control, slider, toggle, value, reset}: ControlNodes): void {
        const {world} = this, ready = example.readyOf(control), current = example.valueOf(control);
        const isToggle = typeof current === "boolean";
        setShown(world, slider.entity, !isToggle);
        setShown(world, toggle.entity, isToggle);
        setShown(world, reset, example.isChanged(control));
        writeInto(world, value, UiText, {text: ready === undefined || current === undefined ? NOT_READY_TEXT : valueText(current)});
        writeInto(world, value, Ink, {text: example.isChanged(control) ? "accent" : "strong"});
        writeInto(world, slider.entity, UiInteractable, {disabled: ready === undefined});
        if (isToggle) writeInto(world, toggle.label, UiText, {text: valueText(!current)});
        else slider.show(this.partOf(ready, current), this.entityManager.getComponent<UiState>(slider.entity, UiState)?.focusVisible === true);
    }

    private partOf(ready: ReadyControl | undefined, value: ControlValue | undefined): number {
        return ready === undefined || typeof value !== "number" ? 0 : partOfRange(ready.range, value);
    }

    private takePointer(example: StageExample, panel: StagePanel): void {
        const events = this.world.resources.getOrCreate(UiEvents), touch = this.world.resources.getOrCreate(TouchScroll);
        for (const {target, button, x} of events.of("press")) {
            const nodes = panel.controls.find(({slider}) => slider.entity === target);
            if (nodes === undefined || button !== PointerButton.Left) continue;
            this._grip = {slider: nodes.slider, pressedX: x, isByTouch: touch.isTouching, isHeld: !touch.isTouching};
            if (!touch.isTouching) this.moveTo(example, nodes, x);
        }
        const grip = this._grip, held = panel.controls.find(({slider}) => slider === grip?.slider);
        if (grip === undefined || held === undefined) return;
        for (const {target, x} of events.of("drag")) {
            if (target !== grip.slider.entity) continue;
            if (!grip.isHeld && !touch.isDragging && Math.abs(this.columnsOn(grip.slider, x) - this.columnsOn(grip.slider, grip.pressedX)) >= TAKES_SLIDER_COLUMNS) {
                grip.isHeld = true;
                touch.letGo();
            }
            if (grip.isHeld) this.moveTo(example, held, x);
        }
        for (const {target, x} of events.of("release")) {
            if (target === grip.slider.entity && !grip.isHeld && !touch.isDragging) this.moveTo(example, held, x);
            this._grip = undefined;
        }
    }

    private moveTo(example: StageExample, {control, slider}: ControlNodes, x: number): void {
        const range = example.readyOf(control)?.range;
        if (range !== undefined) example.change(control, range.least + slider.partAt(this.columnsOn(slider, x)) * (range.most - range.least));
    }

    private columnsOn({entity}: StageSlider, x: number): number {
        return x - screenRectOf(this.world, entity).x;
    }

    private takeKeys(example: StageExample, panel: StagePanel): void {
        const input = this.world.resources.get(Input), {focused} = this.world.resources.getOrCreate(UiFocus);
        const control = input.keyboardClaimed ? undefined : panel.controls.find(({slider}) => slider.entity === focused)?.control;
        if (control === undefined) return;
        for (const event of input.events) {
            const range = example.readyOf(control)?.range, value = example.valueOf(control);
            if (event.type !== "keyDown" || event.alt || event.ctrl || event.meta || range === undefined || typeof value !== "number") continue;
            if (event.key === Key.Right) example.change(control, value + range.step);
            else if (event.key === Key.Left) example.change(control, value - range.step);
        }
    }

    private holdDirection({running}: StageExample): void {
        let wanted = NO_DIRECTION;
        this._directions.stream({read: {button: DirectionButton, state: UiState}}).consume(({button, state}) => {
            if (state.pressed) wanted = button.action;
        });
        const action = wanted === NO_DIRECTION ? undefined : running?.child.resources.tryGet(InputMap)?.actions.find(({name}) => name === wanted);
        const key = action?.keys[0] ?? action?.chords[0]?.key, input = running?.child.resources.getOrCreate(Input);
        if (key === this._heldKey) return;
        if (this._heldKey !== undefined) input?.enqueue({type: "keyUp", key: this._heldKey, ...NO_MODIFIERS});
        if (key !== undefined) input?.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this._heldKey = key;
    }
}
