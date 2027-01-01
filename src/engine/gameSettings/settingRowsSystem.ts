import {BeforeTranslationSystemGroup, ENTITIES_INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System} from "../core";
import type {Entity} from "../core";
import {HostWindow} from "../hostWindow/hostWindow";
import {actionSteps} from "../input/actionSteps";
import {actionStepWithoutKeyDown} from "../input/actionStepWithoutKeyDown";
import {Input} from "../input/input";
import {resolveInputActions} from "../input/inputActionResolution";
import type {ResolvedInputActions} from "../input/inputActionResolution";
import {NO_MODIFIERS} from "../input/inputEvent";
import type {Modifiers} from "../input/inputEvent";
import {Key} from "../input/key";
import {PointerButton} from "../input/pointerButton";
import {parentEntityOf} from "../scene/sceneHierarchy";
import {UiDropdown} from "../ui/dropdown/uiDropdown";
import {UiNumberField} from "../ui/fields/uiNumberField";
import {MENU_ACTION_NAMES} from "../ui/gameMenu/gameMenu";
import {cueMenu, MenuCue} from "../ui/gameMenu/menuCues";
import {UiEvents} from "../ui/input/uiEvents";
import type {UiChangeEvent, UiSubmitEvent} from "../ui/input/uiEvents";
import {UiFocus} from "../ui/input/uiFocus";
import {UiKeyHandlers} from "../ui/input/uiKeyHandlers";
import {popupContaining} from "../ui/popup/uiPopupScope";
import {changeSetting, GameSettings, gameSettingsOf, settingValueOf} from "./gameSettings";
import {SettingKind, SettingRow, SettingValue} from "./settingComponents";
import {isSwitch, steppedSetting, typedSetting} from "./settingRules";
import type {SettingData} from "./settingRules";
import {showInWidget, typedTextIn, widgetValueOf} from "./settingWidgets";

const NO_CHANGES: readonly UiChangeEvent[] = [];
const NO_SUBMITS: readonly UiSubmitEvent[] = [];
const NO_STEPS = 0;
const ONE_STEP = 1;
const NOT_REPEATED = false;
const ALT: Modifiers = {...NO_MODIFIERS, alt: true};
const ROW_ROWS = {read: {row: SettingRow}};
const VALUE_ROWS = {read: {value: SettingValue}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class SettingRowsSystem extends System {
    private readonly _values = this.createEntityQuery([SettingValue]);
    private readonly _rows = this.createEntityQuery([SettingRow]);
    private readonly _shown = new Map<Entity, SettingData>();
    private readonly _rowsToFlip: Entity[] = [];
    private _actions: ResolvedInputActions<typeof MENU_ACTION_NAMES> | undefined;
    private _hasWaitedForSettings = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this._values);
    }

    onUpdate(): void {
        if (this.waitsForSettings()) return;
        for (const entity of this._shown.keys()) if (!this.entityManager.exists(entity)) this._shown.delete(entity);
        this.followInput(this.world.resources.get(Input));
        const changed = this.applyWidgets(), typed = this.applyTypedTexts();
        if (changed || typed) cueMenu(this.world, MenuCue.Move);
        this.hideUselessHostRows();
        this._values.stream(VALUE_ROWS, WITH_ENTITIES).consume(({entity}) => this.refresh(entity));
    }

    private waitsForSettings(): boolean {
        if (this._hasWaitedForSettings || this.world.resources.tryGet(GameSettings) !== undefined) return false;
        this._hasWaitedForSettings = true;
        return true;
    }

    private rowAround(entity: Entity): Readonly<SettingRow> | undefined {
        for (let node: Entity | undefined = entity; node !== undefined; node = parentEntityOf(this.world, node)) {
            const row = this.entityManager.getComponent<SettingRow>(node, SettingRow);
            if (row !== undefined) return gameSettingsOf(this.world).rowOf(row.field);
        }
        return undefined;
    }

    private rowHolding(value: Entity): Readonly<SettingRow> {
        const row = this.rowAround(value);
        if (row === undefined) throw new Error(`"${this.entityManager.nameOf(value) ?? value}" has a SettingValue but sits in no SettingRow`);
        return row;
    }

    private isValue(entity: Entity): boolean {
        return this.entityManager.exists(entity) && this.entityManager.hasComponent(entity, SettingValue);
    }

    private applyWidgets(): boolean {
        let changed = false;
        for (const {target} of this.world.resources.tryGet(UiEvents)?.of("change") ?? NO_CHANGES) {
            if (!this.isValue(target)) continue;
            const row = this.rowHolding(target), value = widgetValueOf(this.world, target, row);
            if (value !== undefined && changeSetting(this.world, row.field, value)) changed = true;
        }
        return changed;
    }

    private applyTypedTexts(): boolean {
        let changed = false;
        for (const {target} of this.world.resources.tryGet(UiEvents)?.of("submit") ?? NO_SUBMITS) {
            const text = this.isValue(target) ? typedTextIn(this.world, target) : undefined;
            if (text === undefined) continue;
            const row = this.rowHolding(target), value = typedSetting(row, text);
            this._shown.delete(target);
            if (value !== undefined && changeSetting(this.world, row.field, value)) changed = true;
        }
        return changed;
    }

    private followInput(input: Input): void {
        const actions = this._actions ??= resolveInputActions(this.world, MENU_ACTION_NAMES);
        const focused = this.world.resources.getOrCreate(UiFocus).focused, clicked = this.clickedRow(), row = this.rowAround(focused);
        if (popupContaining(this.world, focused) !== NULL_ENTITY) this.followOpenList(input, actions);
        else if (clicked !== undefined) this.flip(clicked);
        else if (row !== undefined && input.actionPressed(actions.confirm)) this.confirm(row, focused);
        else if (row !== undefined) this.step(row, focused, actionSteps(this.world, actions.right) - actionSteps(this.world, actions.left));
    }

    private clickedRow(): Readonly<SettingRow> | undefined {
        const click = this.world.resources.tryGet(UiEvents)?.of("click").find(({button, target}) => button === PointerButton.Left && !this.isValue(target) && this.rowAround(target) !== undefined);
        return click === undefined ? undefined : this.rowAround(click.target);
    }

    private flip(row: Readonly<SettingRow>): boolean {
        return isSwitch(row) && changeSetting(this.world, row.field, steppedSetting(row, settingValueOf(this.world, row.field), ONE_STEP));
    }

    private confirm(row: Readonly<SettingRow>, focused: Entity): void {
        const flipped = this.flip(row);
        if (!this.isValue(focused)) return;
        if (flipped) cueMenu(this.world, MenuCue.Move);
        else if (this.entityManager.hasComponent(focused, UiDropdown)) this.pressWidgetKey(Key.Down, ALT);
    }

    private step(row: Readonly<SettingRow>, focused: Entity, steps: number): void {
        const isSteppable = row.kind !== SettingKind.Text && row.kind !== SettingKind.OptionalInteger;
        if (steps === NO_STEPS || !isSteppable) return;
        if (this.isValue(focused) && this.entityManager.hasComponent(focused, UiNumberField)) {
            this.pressWidgetKey(steps > NO_STEPS ? Key.Up : Key.Down);
            return;
        }
        const changed = changeSetting(this.world, row.field, steppedSetting(row, settingValueOf(this.world, row.field), steps));
        cueMenu(this.world, changed ? MenuCue.Move : MenuCue.Denied);
    }

    private followOpenList(input: Input, actions: ResolvedInputActions<typeof MENU_ACTION_NAMES>): void {
        if (input.actionPressed(actions.confirm)) this.pressWidgetKey(Key.Enter);
        else if (input.actionPressed(actions.back)) this.pressWidgetKey(Key.Escape);
        else if (actionStepWithoutKeyDown(this.world, actions.down)) this.pressWidgetKey(Key.Down);
        else if (actionStepWithoutKeyDown(this.world, actions.up)) this.pressWidgetKey(Key.Up);
    }

    private pressWidgetKey(key: Key, modifiers: Modifiers = NO_MODIFIERS): void {
        const handlers = this.world.resources.tryGet(UiKeyHandlers), focused = this.world.resources.getOrCreate(UiFocus).focused;
        const event = {type: "keyDown", key, repeat: NOT_REPEATED, ...modifiers} as const;
        if (handlers?.keyDown(event, focused, this.world) !== true) handlers?.keyDownAfterTextField(event, focused, this.world);
    }

    private hideUselessHostRows(): void {
        this._rows.stream(ROW_ROWS, ENTITIES_INCLUDING_DISABLED).consume(this.collectRowToFlip);
        if (this._rowsToFlip.length === 0) return;
        for (const entity of this._rowsToFlip) this.entityManager.setEnabledState(entity, !this.entityManager.isEnabled(entity));
        this._rowsToFlip.length = 0;
    }

    private readonly collectRowToFlip = ({entity, row}: {entity: Entity, row: Readonly<Pick<SettingRow, "kind">>}): void => {
        const usable = this.usableByHost(row.kind);
        if (usable !== undefined && this.entityManager.isEnabled(entity) !== usable) this._rowsToFlip.push(entity);
    };

    private usableByHost(kind: SettingKind): boolean | undefined {
        switch (kind) {
            case SettingKind.Fullscreen:
                return this.world.resources.tryGet(HostWindow)?.fullscreenSwitchable === true;
            case SettingKind.KeepScreenOn:
                return this.world.resources.tryGet(HostWindow)?.keepScreenOnSupported === true;
            default:
                return undefined;
        }
    }

    private refresh(entity: Entity): void {
        const row = this.rowHolding(entity), value = settingValueOf(this.world, row.field);
        if (this._shown.has(entity) && this._shown.get(entity) === value) return;
        this._shown.set(entity, value);
        showInWidget(this.world, entity, row, value);
    }
}
