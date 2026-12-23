import type {Component, Entity, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiFocusable, UiInteractable, UiLayout, UiNumberField, UiOffset, UiSize, UiState, UiTextField, uiTextMetricsOf} from "@jsengine/engine/ui";
import {UiRichText} from "@jsengine/engine/ui/richText";
import type {UiRichTextFont} from "@jsengine/engine/ui/richText";
import type {FlowBox} from "../flow/flowRun";
import type {FontWidths} from "../look/textWidth";
import {alwaysHit, AT_START, filledBox, fixedSize} from "../look/uiNodes";
import type {UiNodes} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";
import {HoldsSideways} from "../page/holdsSideways";
import {setShown} from "../shell/shellSize";
import type {DocsPalette} from "../../generated/config";
import type {LiveValue} from "./liveValue";

export type KeyPlace = "code" | "sentence";

export interface KeyLook {
    readonly font: UiRichTextFont;
    readonly face: TextColor;
    readonly edge: TextColor;
    readonly text: TextColor;
    readonly place: KeyPlace;
}

export interface KeyKit {
    readonly world: World;
    readonly nodes: UiNodes;
    readonly widths: FontWidths;
    readonly palette: Readonly<DocsPalette>;
    readonly isByTouch: boolean;
}

export type KeyRole =
    | {readonly kind: "value", readonly value: LiveValue}
    | {readonly kind: "press", readonly action: string, readonly text: string};

const SIDES = 2;
const FACE_ROWS = 1;

export function valueLook({value, valueEdge, valueText}: Readonly<DocsPalette>, place: KeyPlace): KeyLook {
    return {font: "code", face: value, edge: valueEdge, text: valueText, place};
}

export function pressLook({action, actionEdge, actionText}: Readonly<DocsPalette>): KeyLook {
    return {font: "prose", face: action, edge: actionEdge, text: actionText, place: "sentence"};
}

export class LiveKey implements FlowBox {
    public readonly entity: Entity;
    public readonly face: Entity;
    private readonly _label: Entity;
    private readonly _edge: Entity | undefined;
    private readonly _ring: Entity | undefined;
    private readonly _touchArea: Entity | undefined;
    private _text = "";
    private _foreground: TextColor;
    private _columns = 0;
    private _spareColumns = 0;
    private _pressedRows = 0;
    private _background: TextColor | undefined;
    private _isTyped = false;
    private _isReady = false;

    public constructor(private readonly kit: KeyKit, parent: Entity, public readonly world: number, public readonly role: KeyRole, private readonly look: KeyLook) {
        const {nodes, palette} = kit, {metrics} = nodes;
        this._foreground = look.text;
        this.entity = nodes.layer(parent, "live key", {columns: 1, rows: FACE_ROWS}, AT_START, [new UiLayout()]);
        if (nodes.drawsShapes) {
            this._ring = nodes.layer(this.entity, "key ring", {columns: 1, rows: FACE_ROWS + metrics.keyEdgeRows + SIDES * metrics.ringRows}, AT_START, [filledBox(palette.text, metrics.keyCornerRadius + metrics.ringColumns)]);
            this._edge = nodes.layer(this.entity, "key edge", {columns: 1, rows: FACE_ROWS + metrics.keyEdgeRows}, AT_START, [filledBox(look.edge, metrics.keyCornerRadius)]);
            setShown(kit.world, this._ring, false);
        }
        this.face = nodes.layer(this.entity, "key face", {columns: 1, rows: FACE_ROWS}, AT_START, [
            filledBox(look.face, metrics.keyCornerRadius), Object.assign(new UiLayout(), {paddingLeft: this.paddingColumns, paddingRight: this.paddingColumns}), Object.assign(new UiInteractable(), {disabled: role.kind === "value"}), Object.assign(new UiFocusable(), {focusOnClick: false}),
        ]);
        this._label = nodes.textLine(this.face, [], 1, AT_START);
        if (kit.isByTouch && nodes.drawsShapes && look.place === "sentence") {
            this._touchArea = nodes.layer(this.face, "touch area", {columns: 1, rows: FACE_ROWS + SIDES * metrics.touchPaddingRows}, {x: 0, y: -metrics.touchPaddingRows}, [alwaysHit()]);
        }
        this.showText(role.kind === "value" ? role.value.text : role.text);
    }

    public get columns(): number {
        return this._columns;
    }

    public get takesSideways(): boolean {
        return this._isReady && this.role.kind === "value" && this.role.value.steps !== undefined;
    }

    public update(): void {
        const {role, kit: {world, nodes: {metrics}}} = this, state = world.entityManager.getComponent<UiState>(this.face, UiState)!;
        if (role.kind === "value" && !this._isReady && role.value.field !== undefined) this.becomeReady(role.value);
        if (role.kind === "press") this.showText(role.text);
        else if (this.takesSideways && state.focused) this.showTyped(this.typedText);
        else this.showText(role.value.text);
        if (this._edge === undefined) this.paint(state);
        else this.moveTo(state.pressed && !state.disabled ? metrics.keyPressedRows : 0);
        if (role.kind !== "value") return;
        if (this._ring !== undefined) setShown(world, this._ring, role.value.isChanged);
        if (this.takesSideways) this.showNumber(role.value, state.focused);
    }

    private moveTo(rows: number): void {
        if (rows === this._pressedRows) return;
        this._pressedRows = rows;
        writeInto(this.kit.world, this.face, UiOffset, {y: rows});
    }

    private paint({focused, focusVisible}: Readonly<UiState>): void {
        const {role, look, kit: {world, palette}} = this, isTyped = focused && this.takesSideways;
        const isMarked = !isTyped && (focusVisible || role.kind === "value" && role.value.isChanged);
        const background = !isMarked ? look.face : focusVisible ? palette.link : palette.text, foreground = isMarked ? palette.page : look.text;
        if (background !== this._background) writeInto(world, this.face, UiBox, {background, hoveredBackground: background, pressedBackground: background, focusedBackground: background});
        this._background = background;
        if (foreground !== this._foreground) this.write(this._text, foreground);
    }

    private get typedText(): string {
        const {text, placeholder} = this.kit.world.entityManager.getComponent<UiTextField>(this.face, UiTextField)!;
        return text || placeholder;
    }

    private get caretColumns(): number {
        return Math.max(0, uiTextMetricsOf(this.kit.world).caretUnits - this.paddingColumns);
    }

    private get standsOut(): boolean {
        return this.look.place === "code" && this.kit.nodes.metrics.keysStandOut;
    }

    private get paddingColumns(): number {
        const {codeKeyPaddingColumns, keyPaddingColumns} = this.kit.nodes.metrics;
        return this.standsOut ? codeKeyPaddingColumns : keyPaddingColumns;
    }

    private showTyped(text: string): void {
        const {kit: {widths}, look: {font}} = this;
        this.showText(text, this.caretColumns + Math.max(0, widths.prose(text) - widths[font](text)));
    }

    private showText(text: string, spareColumns: number = 0): void {
        const {look: {font}, kit: {world, widths, nodes: {metrics}}} = this;
        if (text === this._text && spareColumns === this._spareColumns) return;
        this._text = text;
        this._spareColumns = spareColumns;
        const columns = widths[font](text) + spareColumns, faceColumns = columns + SIDES * this.paddingColumns, left = this.standsOut ? -this.paddingColumns : metrics.keyMarginColumns;
        this._columns = this.standsOut ? columns : faceColumns + SIDES * metrics.keyMarginColumns;
        this.write(text, this._foreground);
        writeInto(world, this._label, UiSize, {width: columns});
        writeInto(world, this.entity, UiSize, {width: this._columns});
        this.stretch(this.face, left, faceColumns);
        if (this._edge !== undefined) this.stretch(this._edge, left, faceColumns);
        if (this._touchArea !== undefined) this.stretch(this._touchArea, -this.paddingColumns, faceColumns);
        if (this._ring === undefined) return;
        this.stretch(this._ring, left - metrics.ringColumns, faceColumns + SIDES * metrics.ringColumns);
        writeInto(world, this._ring, UiOffset, {y: -metrics.ringRows});
    }

    private write(text: string, foreground: TextColor): void {
        this._foreground = foreground;
        this.kit.world.entityManager.getComponent<UiRichText>(this._label, UiRichText)!.spans = [{text, font: this.look.font, foreground}];
    }

    private stretch(entity: Entity, x: number, width: number): void {
        writeInto(this.kit.world, entity, UiOffset, {x});
        writeInto(this.kit.world, entity, UiSize, {width});
    }

    private becomeReady({name, steps, current, startText}: LiveValue): void {
        const {world, palette} = this.kit, {entityManager} = world;
        this._isReady = true;
        writeInto(world, this.face, UiInteractable, {disabled: false});
        if (steps === undefined || typeof current !== "number") return;
        const added: readonly Component[] = [
            new HoldsSideways(),
            Object.assign(new UiTextField(), {foreground: this.look.face, selectionBackground: palette.valueEdge, caretColor: this.look.text, placeholder: startText, placeholderColor: palette.valueEdge}),
            Object.assign(new UiNumberField(), {value: current, min: name.least ?? -Infinity, max: Infinity, step: steps.step, exact: true}),
        ];
        for (const component of added) entityManager.addComponent(this.face, component);
        if (this._touchArea !== undefined) entityManager.addComponent(this._touchArea, new HoldsSideways());
    }

    private showNumber({current}: LiveValue, isFocused: boolean): void {
        const {world} = this.kit, field = world.entityManager.getComponent<UiNumberField>(this.face, UiNumberField)!;
        if (typeof current === "number" && field.value !== current) field.value = current;
        if (isFocused === this._isTyped) return;
        this._isTyped = isFocused;
        const caretColumns = isFocused ? uiTextMetricsOf(world).caretUnits : 0;
        writeInto(world, this.face, UiLayout, {paddingRight: Math.max(0, this.paddingColumns - caretColumns)});
        setShown(world, this._label, !isFocused);
        writeInto(world, this.face, UiTextField, {foreground: isFocused ? this.look.text : this.look.face});
    }
}
