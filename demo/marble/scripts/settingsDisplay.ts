import {commandBufferOf, Unchanged} from "@jsengine/engine/core";
import type {Entity, EntityManager, EntityQuery, World} from "@jsengine/engine/core";
import {HostWindow} from "@jsengine/engine/hostWindow";
import {Parent} from "@jsengine/engine/translation";
import {formatHudText, UiSlider, UiText, UiToggle} from "@jsengine/engine/ui";
import {MarbleConfig} from "../generated/config";
import type {MarbleSettings, SettingsTexts} from "../generated/config";
import {loadedSettingsOf, marbleProgressOf} from "./progress";
import {flagSettingOf, percentSettingOf, settingRangeOf} from "./settingFields";
import {MarbleSetting, SettingRow, SettingsNotice, SettingValue} from "./settingsComponents";
import {uiSizeWorksOn} from "./uiSize";

const HIDDEN = false;
const SHOWN = true;
export const NO_NOTICE = "";
const VALUE_ROWS = {read: {value: SettingValue}, write: {label: UiText}};
const WITH_ENTITIES = {includeEntity: true} as const;
const NOTHING_SHOWN = -1;

interface ValueRow {
    readonly entity: Entity;
    readonly label: UiText;
}

function flagTextOf(texts: SettingsTexts, setting: MarbleSetting, on: boolean): string {
    if (setting === MarbleSetting.Effects) return on ? texts.fullEffectsText : texts.reducedEffectsText;
    return on ? texts.onText : texts.offText;
}

export function settingRowOf(entityManager: EntityManager, entity: Entity): SettingRow | undefined {
    const own = entityManager.getComponent<SettingRow>(entity, SettingRow);
    if (own !== undefined) return own;
    const parent = entityManager.getComponent<Parent>(entity, Parent)?.entity;
    return parent === undefined ? undefined : entityManager.getComponent<SettingRow>(parent, SettingRow);
}

function settingAvailable(world: World, setting: MarbleSetting): boolean {
    if (setting === MarbleSetting.UiSize) return uiSizeWorksOn(world);
    if (setting === MarbleSetting.Fullscreen) return world.resources.tryGet(HostWindow)?.fullscreenSwitchable === true;
    return true;
}

export function hideUnavailableRows(world: World, menuEntities: readonly Entity[]): void {
    const entityManager = world.entityManager, buffer = commandBufferOf(world);
    for (const entity of menuEntities) {
        const row = entityManager.getComponent<SettingRow>(entity, SettingRow);
        if (row !== undefined && !settingAvailable(world, row.setting)) buffer.setEnabledState(entity, HIDDEN);
    }
}

export function showNotice(world: World, menuEntities: readonly Entity[], noticeOrEmpty: string): void {
    const entityManager = world.entityManager, buffer = commandBufferOf(world);
    for (const entity of menuEntities) {
        const label = entityManager.hasComponent(entity, SettingsNotice) ? entityManager.getComponent<UiText>(entity, UiText) : undefined;
        if (label === undefined) continue;
        label.text = noticeOrEmpty;
        buffer.setEnabledState(entity, noticeOrEmpty === NO_NOTICE ? HIDDEN : SHOWN);
    }
}

export class SettingsDisplay {
    private _settings!: MarbleSettings;
    private _texts!: SettingsTexts;
    private _world!: World;
    private _shownRevision = NOTHING_SHOWN;

    public constructor(private readonly _values: EntityQuery<[typeof SettingValue, typeof UiText]>) {
    }

    public forget(): void {
        this._shownRevision = NOTHING_SHOWN;
    }

    public refresh(world: World): void {
        const revision = marbleProgressOf(world).settingsRevision;
        if (revision === this._shownRevision) return;
        this._shownRevision = revision;
        this._world = world;
        this._settings = loadedSettingsOf(world);
        this._texts = world.resources.get(MarbleConfig).settingsTexts;
        this._values.stream(VALUE_ROWS, WITH_ENTITIES).consume(this.showRow);
    }

    private readonly showRow = (row: ValueRow): typeof Unchanged | undefined => {
        const entityManager = this._world.entityManager, setting = settingRowOf(entityManager, row.entity)?.setting;
        if (setting === undefined) return Unchanged;
        const percent = percentSettingOf(this._settings, setting), range = settingRangeOf(this._world, setting);
        const slider = entityManager.getComponent<UiSlider>(row.entity, UiSlider), toggle = entityManager.getComponent<UiToggle>(row.entity, UiToggle);
        if (slider !== undefined && percent !== undefined && range !== undefined) {
            slider.min = range.min;
            slider.max = range.max;
            slider.step = range.step;
            slider.value = percent;
            return this.showText(row.label, formatHudText(this._texts.percentText, {percent}));
        }
        const on = flagSettingOf(this._settings, setting);
        if (toggle === undefined || on === undefined) return Unchanged;
        toggle.on = on;
        return this.showText(row.label, flagTextOf(this._texts, setting, on));
    };

    private showText(label: UiText, text: string): typeof Unchanged | undefined {
        if (label.text === text) return Unchanged;
        label.text = text;
        return undefined;
    }
}
