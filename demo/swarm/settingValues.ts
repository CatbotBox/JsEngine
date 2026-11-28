import {EntityQuery} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {UiEvents, UiText, UiTextField, UiToggle} from "@jsengine/engine/ui";
import type {UiChangeEvent, UiSubmitEvent} from "@jsengine/engine/ui";
import {SwarmSettingKind, SwarmSettingValue} from "./components";
import type {SwarmSetting} from "./components";
import {SwarmConfig} from "./config";
import {readSetting, readSwitchSetting, readTextSetting, writeSetting, writeSwitchSetting, writeTextSetting} from "./settingPath";
import {requireSettingOf} from "./settingRows";
import {formatSetting, parsedSetting, settingIsOn, toggledSetting} from "./settingText";
import type {ShownSetting} from "./settingText";

export const CONFIG_NAME = "SwarmConfig";

const NO_SUBMITS: readonly UiSubmitEvent[] = [];
const NO_CHANGES: readonly UiChangeEvent[] = [];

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
            if (field !== undefined && entityManager.getComponent<SwarmSettingValue>(entity, SwarmSettingValue) !== undefined) this.submit(entity, field.text);
        }
    }

    public applyToggles(): void {
        const changes = this._world.resources.tryGet(UiEvents)?.of("change") ?? NO_CHANGES;
        const entityManager = this._world.entityManager;
        for (let i = 0; i < changes.length; i++) {
            const entity = changes[i].target;
            const toggle = entityManager.getComponent<UiToggle>(entity, UiToggle);
            if (toggle === undefined || entityManager.getComponent<SwarmSettingValue>(entity, SwarmSettingValue) === undefined) continue;
            const setting = requireSettingOf(entityManager, entity);
            this.write(this._world.resources.get(SwarmConfig), setting, toggledSetting(setting, toggle.on));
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
        if (setting.kind === SwarmSettingKind.Text) return readTextSetting(config, setting.field, CONFIG_NAME);
        if (setting.kind === SwarmSettingKind.Switch) return readSwitchSetting(config, setting.field, CONFIG_NAME);
        return readSetting(config, setting.field, CONFIG_NAME);
    }

    private write(config: SwarmConfig, setting: Readonly<SwarmSetting>, value: ShownSetting): void {
        if (typeof value === "string") writeTextSetting(config, setting.field, CONFIG_NAME, value);
        else if (typeof value === "boolean") writeSwitchSetting(config, setting.field, CONFIG_NAME, value);
        else writeSetting(config, setting.field, CONFIG_NAME, value);
    }

    private show(entity: Entity, setting: Readonly<SwarmSetting>, value: ShownSetting): void {
        this._shown.set(entity, value);
        const entityManager = this._world.entityManager;
        const toggle = entityManager.getComponent<UiToggle>(entity, UiToggle);
        if (toggle !== undefined) {
            toggle.on = settingIsOn(value);
            return;
        }
        const shown = entityManager.getComponent<UiTextField>(entity, UiTextField) ?? entityManager.getComponent<UiText>(entity, UiText);
        if (shown === undefined) throw new Error(`"${entityManager.nameOf(entity) ?? entity}" shows a SwarmSettingValue but has no UiText or UiTextField to show it in`);
        if (typeof value === "boolean") throw new Error(`"${entityManager.nameOf(entity) ?? entity}" shows the on/off setting "${setting.field}" but has no UiToggle to show it in`);
        shown.text = formatSetting(setting, value);
    }
}
