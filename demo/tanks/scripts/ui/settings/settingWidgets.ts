import {EntityQuery} from "@jsengine/engine/core";
import type {Entity, EntityManager, World} from "@jsengine/engine/core";
import {Parent} from "@jsengine/engine/translation";
import {formattedNumber, UiEvents, UiSlider, UiText, UiToggle} from "@jsengine/engine/ui";
import type {UiChangeEvent} from "@jsengine/engine/ui";
import {TanksConfig} from "../../../generated/config";
import {TanksSetting, TanksSettingKind, TanksSettingValue} from "./settingsComponents";
import {readSetting, writeSetting} from "./settingPath";
import type {SettingValue} from "./settingPath";
import {rememberSetting, TANKS_CONFIG_NAME} from "./savedSettings";

const NO_CHANGES: readonly UiChangeEvent[] = [];
const STEP_UP = 1;
const VALUE_ROWS = {read: {value: TanksSettingValue}};
const WITH_ENTITIES = {includeEntity: true} as const;

export function settingOf(entityManager: EntityManager, entity: Entity): TanksSetting | undefined {
    for (let node: Entity | undefined = entity; node !== undefined; node = entityManager.getComponent<Parent>(node, Parent)?.entity) {
        const setting = entityManager.getComponent<TanksSetting>(node, TanksSetting);
        if (setting !== undefined) return setting;
    }
    return undefined;
}

function requireSettingOf(entityManager: EntityManager, entity: Entity): TanksSetting {
    const setting = settingOf(entityManager, entity);
    if (setting !== undefined) return setting;
    throw new Error(`"${entityManager.nameOf(entity) ?? entity}" in the settings menu sits in no TanksSetting row`);
}

function steppedValue(setting: Readonly<TanksSetting>, value: number, direction: number): number {
    const stepped = Math.round((value + direction * setting.step) / setting.step) * setting.step;
    return Math.min(setting.max, Math.max(setting.min, Number(stepped.toFixed(setting.decimals))));
}

export class SettingWidgets {
    private readonly _values: EntityQuery<[typeof TanksSettingValue]>;
    private readonly _shown = new Map<Entity, SettingValue>();

    public constructor(private readonly _world: World) {
        this._values = new EntityQuery(_world, [TanksSettingValue]);
    }

    public appliesChanges(): boolean {
        const changes = this._world.resources.tryGet(UiEvents)?.of("change") ?? NO_CHANGES;
        const entityManager = this._world.entityManager;
        let changed = false;
        for (let i = 0; i < changes.length; i++) {
            const entity = changes[i].target;
            if (!entityManager.hasComponent(entity, TanksSettingValue)) continue;
            const toggle = entityManager.getComponent<UiToggle>(entity, UiToggle);
            const slider = entityManager.getComponent<UiSlider>(entity, UiSlider);
            const value = toggle?.on ?? slider?.value;
            if (value !== undefined && this.writes(requireSettingOf(entityManager, entity), value)) changed = true;
        }
        return changed;
    }

    public adjusts(focused: Entity, direction: number): boolean {
        const setting = settingOf(this._world.entityManager, focused);
        if (setting === undefined) return false;
        const value = this.read(setting);
        return this.writes(setting, typeof value === "boolean" ? direction === STEP_UP : steppedValue(setting, value, direction));
    }

    public toggles(focused: Entity): boolean {
        const setting = settingOf(this._world.entityManager, focused);
        if (setting === undefined || setting.kind !== TanksSettingKind.Flag) return false;
        return this.writes(setting, !this.read(setting));
    }

    public refresh(): void {
        this._values.stream(VALUE_ROWS, WITH_ENTITIES).consume(({entity}) => {
            const setting = requireSettingOf(this._world.entityManager, entity);
            const value = this.read(setting);
            if (this._shown.get(entity) === value) return;
            this.show(entity, setting, value);
        });
    }

    public forget(): void {
        this._shown.clear();
    }

    private read(setting: Readonly<TanksSetting>): SettingValue {
        return readSetting(this._world.resources.get(TanksConfig), setting.field, TANKS_CONFIG_NAME);
    }

    private writes(setting: Readonly<TanksSetting>, value: SettingValue): boolean {
        if (this.read(setting) === value) return false;
        writeSetting(this._world.resources.get(TanksConfig), setting.field, TANKS_CONFIG_NAME, value);
        rememberSetting(this._world, setting.field, value);
        return true;
    }

    private show(entity: Entity, setting: Readonly<TanksSetting>, value: SettingValue): void {
        this._shown.set(entity, value);
        const entityManager = this._world.entityManager, name = entityManager.nameOf(entity) ?? entity;
        const toggle = entityManager.getComponent<UiToggle>(entity, UiToggle);
        if (toggle !== undefined) {
            if (typeof value !== "boolean") throw new Error(`"${name}" shows "${setting.field}" in a UiToggle, which needs an on/off value, not ${value}`);
            toggle.on = value;
            return;
        }
        const slider = entityManager.getComponent<UiSlider>(entity, UiSlider);
        if (slider === undefined) throw new Error(`"${name}" shows "${setting.field}" but has no UiSlider or UiToggle to show it in`);
        if (typeof value !== "number") throw new Error(`"${name}" shows "${setting.field}" in a UiSlider, which needs a number, not ${value}`);
        slider.min = setting.min;
        slider.max = setting.max;
        slider.step = setting.step;
        slider.decimals = setting.decimals;
        slider.value = value;
        const label = entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined) label.text = formattedNumber(value, setting.decimals);
    }
}
