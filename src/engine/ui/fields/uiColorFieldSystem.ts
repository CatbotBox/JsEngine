import {EntityCommandBufferSystem, NULL_ENTITY, System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {Input} from "../../input/input";
import {PointerButton} from "../../input/pointerButton";
import {PACKED_RGB_MASK} from "../../rendering/packedRgb";
import {UiColorField} from "./uiColorField";
import {colorFieldLeadingColumns} from "./uiColorFieldColumns";
import {UiColorFieldDrawer} from "./uiColorFieldDrawer";
import {UiColorFieldState} from "./uiColorFieldState";
import {colorFieldThemeOf, UiColorFieldThemeWatch} from "./uiColorFieldTheme";
import {UiColorPicker} from "./uiColorPicker";
import {fractionAtOffset} from "./uiColorPickerAxis";
import {UiColorPickerDrawer} from "./uiColorPickerDrawer";
import {UiColorPickerEscapeKeys, UiColorPickerKeys} from "./uiColorPickerKeys";
import {UI_COLOR_PICKER_PART_ROLES} from "./uiColorPickerPart";
import type {UiColorPickerPart} from "./uiColorPickerPart";
import {closeColorPicker, colorPickerOf, forgetColorPicker, openColorPicker, restyleColorPicker} from "./uiColorPickerPopup";
import {colorGradientPartOf, colorPickerPartOf} from "./uiColorPickerTarget";
import {adoptPickerRgb, followPickerRgb, setPickerHsv, showPickerHex} from "./uiColorPickerValue";
import {HIGHEST_FRACTION, parsedHexColor} from "./uiColorValue";
import {UiContentBox} from "../node/uiContentBox";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiEvents} from "../input/uiEvents";
import type {UiDragEvent, UiPressEvent} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {EMITS_CANCEL, WITHOUT_CANCEL} from "../popup/uiPopupClose";
import {isWithinEntity} from "../popup/uiPopupScope";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiTextMetricsWatch} from "../text/textMetricsWatch";
import {UiPopupDismissSystem} from "../popup/uiPopupDismissSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;
const NO_POSITION = 0;
const FIELD_LOOK_COMPONENTS = {read: {field: UiColorField}, write: {text: UiText}};
const FIELD_STATE_COMPONENTS = {read: {state: UiColorFieldState}};

export class UiColorFieldSystem extends System {
    private readonly _fields = this.createEntityQuery([UiColorField, UiColorFieldState, UiText]);
    private readonly _changedFields = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _everyField = {includeDisabled: INCLUDE_DISABLED};
    private readonly _themeWatch = new UiColorFieldThemeWatch();
    private readonly _metricsWatch = new UiTextMetricsWatch();
    private readonly _fieldDrawer = new UiColorFieldDrawer(this);
    private readonly _pickerDrawer = new UiColorPickerDrawer(this);
    private readonly _content = new UiContentBox();
    private readonly _opened: Entity[] = [];
    private readonly _closing: Entity[] = [];
    private readonly _lost: Entity[] = [];
    private readonly _shown: Entity[] = [];
    private _keys!: UiColorPickerKeys;
    private _escapeKeys!: UiColorPickerEscapeKeys;
    private _dragged: Entity = NULL_ENTITY;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem, UiPopupDismissSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._fields);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(Input);
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        const drawers = resources.getOrCreate(UiContentDrawers);
        drawers.add(this._fieldDrawer);
        drawers.add(this._pickerDrawer);
        this._keys = new UiColorPickerKeys(this.world);
        this._escapeKeys = new UiColorPickerEscapeKeys(this.world);
        const keyHandlers = resources.getOrCreate(UiKeyHandlers);
        keyHandlers.add(this._keys);
        keyHandlers.addAfterTextField(this._escapeKeys);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        const drawers = resources.tryGet(UiContentDrawers);
        drawers?.remove(this._fieldDrawer);
        drawers?.remove(this._pickerDrawer);
        const keyHandlers = resources.tryGet(UiKeyHandlers);
        keyHandlers?.remove(this._keys);
        keyHandlers?.remove(this._escapeKeys);
    }

    override onDisable(): void {
        this._dragged = NULL_ENTITY;
    }

    onUpdate() {
        this.syncFieldLooks();
        const events = this.world.resources.getOrCreate(UiEvents);
        const all = events.events;
        const count = all.length;
        const submits = events.of("submit");
        for (let i = 0; i < submits.length; i++) this.submitHex(submits[i].target);
        for (let i = 0; i < count; i++) {
            const event = all[i];
            if (event.type === "click" && event.button === PointerButton.Left) this.toggle(event.target);
            else if (event.type === "press" && event.button === PointerButton.Left) this.press(event);
            else if (event.type === "drag" && event.button === PointerButton.Left && event.target === this._dragged) this.drag(event);
            else if (event.type === "release" && event.button === PointerButton.Left && event.target === this._dragged) this._dragged = NULL_ENTITY;
        }
        this.settleOpenPickers();
    }

    private syncFieldLooks(): void {
        const theme = colorFieldThemeOf(this.world);
        const themeChanged = this._themeWatch.differs(theme);
        if (themeChanged) this._themeWatch.record(theme);
        const metrics = uiTextMetricsOf(this.world), metricsChanged = this._metricsWatch.changed(metrics);
        this._changedFields.filterLastUpdated = this.lastUpdateStamp;
        this._fields.stream(FIELD_LOOK_COMPONENTS, themeChanged || metricsChanged ? this._everyField : this._changedFields).consume(({text}) => {
            const leadingColumns = colorFieldLeadingColumns(theme, text.text, metrics);
            if (text.leadingColumns === leadingColumns) return Unchanged;
            text.leadingColumns = leadingColumns;
            return undefined;
        });
        if (themeChanged) this.restyleOpenPickers();
    }

    private restyleOpenPickers(): void {
        const theme = colorFieldThemeOf(this.world);
        const entityManager = this.entityManager;
        this._fields.stream(FIELD_STATE_COMPONENTS).consume(({state}) => {
            if (state.popup !== NULL_ENTITY && entityManager.exists(state.popup)) restyleColorPicker(this.world, state.popup, theme);
        });
    }

    private toggle(target: Entity): void {
        const entityManager = this.entityManager;
        if (!entityManager.exists(target) || !entityManager.hasComponent(target, UiColorField) || !acceptsUiInput(entityManager, target)) return;
        if (this.stateOf(target).popup === NULL_ENTITY) openColorPicker(this.world, target);
        else closeColorPicker(this.world, target, EMITS_CANCEL);
    }

    private press(press: UiPressEvent): void {
        this._dragged = NULL_ENTITY;
        const part = colorGradientPartOf(this.world, press.target);
        if (part === undefined) return;
        this._dragged = press.target;
        this.pick(part, press.target, press.origin, press.x, press.y);
    }

    private drag(drag: UiDragEvent): void {
        const part = colorGradientPartOf(this.world, drag.target);
        if (part === undefined) {
            this._dragged = NULL_ENTITY;
            return;
        }
        this.pick(part, drag.target, drag.origin, drag.x, drag.y);
    }

    private pick(part: Readonly<UiColorPickerPart>, partEntity: Entity, origin: Entity, x: number, y: number): void {
        const picker = this.entityManager.getComponent<UiColorPicker>(part.picker, UiColorPicker)!;
        const content = measuredContentOf(this.entityManager, partEntity, this._content);
        const across = fractionAtOffset(x - content.left, content.width);
        const down = fractionAtOffset(y - content.top, content.height);
        if (part.role === UI_COLOR_PICKER_PART_ROLES.square) setPickerHsv(this.world, picker, picker.hue, across, HIGHEST_FRACTION - down, origin, x, y);
        else setPickerHsv(this.world, picker, down, picker.saturation, picker.brightness, origin, x, y);
    }

    private submitHex(target: Entity): void {
        const part = colorPickerPartOf(this.world, target);
        if (part === undefined || part.role !== UI_COLOR_PICKER_PART_ROLES.hex) return;
        const entityManager = this.entityManager;
        const picker = entityManager.getComponent<UiColorPicker>(part.picker, UiColorPicker)!;
        const textField = entityManager.getComponent<UiTextField>(target, UiTextField);
        const rgb = textField === undefined ? undefined : parsedHexColor(textField.text);
        if (rgb === undefined) showPickerHex(this.world, picker);
        else adoptPickerRgb(this.world, picker, rgb, target, NO_POSITION, NO_POSITION);
        const submittedWithEnter = this.world.resources.getOrCreate(UiFocus).focused === target;
        if (submittedWithEnter) closeColorPicker(this.world, picker.field, WITHOUT_CANCEL);
    }

    private settleOpenPickers(): void {
        const opened = this._opened, closing = this._closing, lost = this._lost, shown = this._shown;
        opened.length = 0;
        closing.length = 0;
        lost.length = 0;
        shown.length = 0;
        const focused = this.world.resources.getOrCreate(UiFocus).focused;
        const entityManager = this.entityManager;
        this._fields.stream(FIELD_STATE_COMPONENTS, {includeEntity: true}).consume(({entity, state}) => {
            const popup = state.popup;
            if (popup === NULL_ENTITY) return;
            if (!entityManager.exists(popup)) {
                if (!state.opening) lost.push(entity);
                return;
            }
            if (state.opening) {
                opened.push(entity);
                return;
            }
            const focusStayed = focused === entity || isWithinEntity(this.world, focused, popup);
            if (!focusStayed || !acceptsUiInput(entityManager, entity)) closing.push(entity);
            else shown.push(entity);
        });
        for (let i = 0; i < lost.length; i++) forgetColorPicker(this.stateOf(lost[i]));
        for (let i = 0; i < opened.length; i++) this.stateOf(opened[i]).opening = false;
        for (let i = 0; i < closing.length; i++) closeColorPicker(this.world, closing[i], EMITS_CANCEL);
        for (let i = 0; i < shown.length; i++) this.followFieldValue(shown[i]);
    }

    private followFieldValue(field: Entity): void {
        const picker = colorPickerOf(this.world, field);
        const value = this.entityManager.getComponent<UiColorField>(field, UiColorField)!.value & PACKED_RGB_MASK;
        if (picker !== undefined && picker.shown !== value) followPickerRgb(this.world, picker, value);
    }

    private stateOf(entity: Entity): UiColorFieldState {
        return this.entityManager.getComponent<UiColorFieldState>(entity, UiColorFieldState)!;
    }
}
