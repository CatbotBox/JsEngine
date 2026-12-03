import {EntityQuery} from "@jsengine/engine/core";
import type {Entity, EntityManager, World} from "@jsengine/engine/core";
import {NO_DROPDOWN_SELECTION, UiDropdown, UiEvents, UiNumberField, UiSlider, UiText, UiTextField, UiToggle} from "@jsengine/engine/ui";
import type {UiChangeEvent, UiNumberValue, UiSubmitEvent} from "@jsengine/engine/ui";
import {SwarmSettingKind, SwarmSettingValue} from "./settingsComponents";
import type {SwarmSetting} from "./settingsComponents";
import {SwarmConfig} from "../../../generated/config";
import {readFlagSetting, readSetting, readTextSetting, writeFlagSetting, writeSetting, writeTextSetting} from "./settingPath";
import {requireSettingOf} from "./settingRows";
import {choiceIndexOf, chosenSetting, formatSetting, parsedSetting, settingIsOn, toggledSetting} from "./settingText";
import type {ShownSetting} from "./settingText";
import {rememberSetting} from "./savedSettings";

const CONFIG_NAME = "SwarmConfig";

const NO_SUBMITS: readonly UiSubmitEvent[] = [];
const NO_CHANGES: readonly UiChangeEvent[] = [];

function numberWidgetOf(entityManager: EntityManager, entity: Entity): UiNumberValue | undefined {
    return entityManager.getComponent<UiSlider>(entity, UiSlider) ?? entityManager.getComponent<UiNumberField>(entity, UiNumberField);
}

function showChoice(name: string | Entity, dropdown: UiDropdown, setting: Readonly<SwarmSetting>, value: ShownSetting): void {
    if (dropdown.options.length !== setting.choices.length) {
        throw new Error(`"${name}" lists ${dropdown.options.length} options for the ${setting.choices.length} choices of "${setting.field}"`);
    }
    const index = choiceIndexOf(setting, value);
    if (index === NO_DROPDOWN_SELECTION) throw new Error(`"${name}" shows "${setting.field}" = ${String(value)}, which is none of its choices (${setting.choices.join(", ")})`);
    dropdown.selected = index;
}

function showNumber(widget: UiNumberValue, setting: Readonly<SwarmSetting>, value: number): void {
    widget.min = setting.min;
    widget.max = setting.max;
    widget.step = setting.step;
    widget.decimals = setting.decimals;
    widget.value = value;
}

export class SettingValues {
    private readonly _values: EntityQuery<[typeof SwarmSettingValue]>;
    private readonly _shown = new Map<Entity, ShownSetting>();

    public constructor(private readonly _world: World) {
        this._values = new EntityQuery(_world, [SwarmSettingValue]);
    }

    public applySubmits(): void {
        const submits = this._world.resources.tryGet(UiEvents)?.of("submit") ?? NO_SUBMITS;
        const entityManager = this._world.entityManager;
        for (let i = 0; i < submits.length; i++) {
            const entity = submits[i].target;
            const field = entityManager.getComponent<UiTextField>(entity, UiTextField);
            const showsText = field !== undefined && !entityManager.hasComponent(entity, UiNumberField);
            if (showsText && entityManager.hasComponent(entity, SwarmSettingValue)) this.submit(entity, field.text);
        }
    }

    public applyChanges(): void {
        const changes = this._world.resources.tryGet(UiEvents)?.of("change") ?? NO_CHANGES;
        const entityManager = this._world.entityManager;
        for (let i = 0; i < changes.length; i++) {
            const entity = changes[i].target;
            if (!entityManager.hasComponent(entity, SwarmSettingValue)) continue;
            const toggle = entityManager.getComponent<UiToggle>(entity, UiToggle);
            const widget = numberWidgetOf(entityManager, entity);
            const dropdown = entityManager.getComponent<UiDropdown>(entity, UiDropdown);
            if (toggle === undefined && widget === undefined && dropdown === undefined) continue;
            const setting = requireSettingOf(entityManager, entity);
            const config = this._world.resources.get(SwarmConfig);
            if (dropdown === undefined) {
                this.write(config, setting, toggle === undefined ? widget?.value : toggledSetting(setting, toggle.on));
                continue;
            }
            const chosen = chosenSetting(setting, dropdown.selected);
            if (chosen !== undefined) this.write(config, setting, chosen);
        }
    }

    public refresh(): void {
        const config = this._world.resources.get(SwarmConfig);
        this._values.stream({read: {value: SwarmSettingValue}}, {includeEntity: true}).consume(({entity}) => {
            const setting = requireSettingOf(this._world.entityManager, entity);
            const value = this.read(config, setting);
            if (this._shown.has(entity) && this._shown.get(entity) === value) return;
            this.show(entity, setting, value);
        });
    }

    public forget(): void {
        this._shown.clear();
    }

    private submit(entity: Entity, text: string): void {
        const setting = requireSettingOf(this._world.entityManager, entity);
        const config = this._world.resources.get(SwarmConfig);
        const parsed = parsedSetting(setting, text);
        if (parsed.valid) this.write(config, setting, parsed.value);
        this.show(entity, setting, this.read(config, setting));
    }

    private read(config: SwarmConfig, setting: Readonly<SwarmSetting>): ShownSetting {
        if (setting.kind === SwarmSettingKind.Text || setting.kind === SwarmSettingKind.Choice) return readTextSetting(config, setting.field, CONFIG_NAME);
        if (setting.kind === SwarmSettingKind.Flag) return readFlagSetting(config, setting.field, CONFIG_NAME);
        return readSetting(config, setting.field, CONFIG_NAME);
    }

    private write(config: SwarmConfig, setting: Readonly<SwarmSetting>, value: ShownSetting): void {
        if (typeof value === "string") writeTextSetting(config, setting.field, CONFIG_NAME, value);
        else if (typeof value === "boolean") writeFlagSetting(config, setting.field, CONFIG_NAME, value);
        else writeSetting(config, setting.field, CONFIG_NAME, value);
        rememberSetting(this._world, setting.field, value);
    }

    private show(entity: Entity, setting: Readonly<SwarmSetting>, value: ShownSetting): void {
        this._shown.set(entity, value);
        const entityManager = this._world.entityManager;
        const name = entityManager.nameOf(entity) ?? entity;
        const toggle = entityManager.getComponent<UiToggle>(entity, UiToggle);
        if (toggle !== undefined) {
            toggle.on = settingIsOn(value);
            return;
        }
        const widget = numberWidgetOf(entityManager, entity);
        if (widget !== undefined) {
            if (typeof value !== "number") throw new Error(`"${name}" shows "${setting.field}" in a UiNumberField or UiSlider, which needs a number, not ${value}`);
            showNumber(widget, setting, value);
            const label = entityManager.getComponent<UiText>(entity, UiText);
            if (label !== undefined) label.text = formatSetting(setting, value);
            return;
        }
        const dropdown = entityManager.getComponent<UiDropdown>(entity, UiDropdown);
        if (dropdown !== undefined) {
            showChoice(name, dropdown, setting, value);
            return;
        }
        if (setting.kind === SwarmSettingKind.Number) throw new Error(`"${name}" shows the number setting "${setting.field}" but has no UiNumberField or UiSlider to show it in`);
        if (typeof value === "boolean") throw new Error(`"${name}" shows the on/off setting "${setting.field}" but has no UiToggle to show it in`);
        const shown = entityManager.getComponent<UiTextField>(entity, UiTextField) ?? entityManager.getComponent<UiText>(entity, UiText);
        if (shown === undefined) throw new Error(`"${name}" shows a SwarmSettingValue but has no UiText or UiTextField to show it in`);
        shown.text = formatSetting(setting, value);
    }
}
