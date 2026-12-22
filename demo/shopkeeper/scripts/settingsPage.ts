import {INCLUDING_DISABLED, NULL_ENTITY, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {steppedNumber, UiEvents, UiFocus, UiSlider, UiText} from "@jsengine/engine/ui";
import type {UiChangeEvent} from "@jsengine/engine/ui";
import {beginCoachingFirstShop, shopCoachingOf, toggleCoaching} from "./coaching";
import {ShopHintKind, ShopHintText, ShopMenuAction, ShopSettings, ShopVolume, ShopVolumeSlider} from "./components";
import {fullscreenSwitchable, isFullscreen, toggleFullscreen} from "./fullscreen";
import {enabledMenuActionOf} from "./menuButtons";
import {NO_MENU_STEP} from "./menuInput";
import {ShopPageSystem} from "./menuPage";
import type {PageInput} from "./menuPage";
import {ShopPage} from "./runRequests";
import {resetShopRecords} from "./shopRules";
import {setUiShown, showUiText} from "./uiWrites";
import {setVolume, volumeOf} from "./volumes";
import {ShopConfig} from "../generated/config";

const PANELS = {panel: ShopSettings};
const NO_CHANGES: readonly UiChangeEvent[] = [];
const PERCENT = 100;
const VOLUME_ROWS = {read: {row: ShopVolumeSlider}, write: {slider: UiSlider, label: UiText}};
const SLIDERS = {read: {row: ShopVolumeSlider, slider: UiSlider}};
const SETTINGS_TITLE = "Settings";
const RESET_TITLE = "Reset records?";
const NOTHING_DONE = "";
const RESET_DONE = "Records cleared.";

function volumeOfAction(action: ShopMenuAction | undefined): ShopVolume | undefined {
    if (action === ShopMenuAction.MusicVolume) return ShopVolume.Music;
    return action === ShopMenuAction.SoundVolume ? ShopVolume.Sound : undefined;
}

function switchText(name: string, on: boolean): string {
    return `${name}: ${on ? "on" : "off"}`;
}

export class ShopSettingsSystem extends ShopPageSystem {
    private readonly _panels = this.createEntityQuery([ShopSettings]);
    private readonly _volumeRows = this.createEntityQuery([ShopVolumeSlider, UiSlider, UiText]);
    private _confirming = false;
    private _notice = NOTHING_DONE;

    protected page(): ShopPage {
        return ShopPage.Settings;
    }

    protected prefabField(): string {
        return "ShopConfig.settingsPrefab";
    }

    protected prefabOrUndefined(config: ShopConfig): PrefabAsset | undefined {
        return config.settingsPrefab;
    }

    protected firstFocusRoot(): Entity {
        return this.panel()?.choices ?? NULL_ENTITY;
    }

    protected override opened(): void {
        beginCoachingFirstShop(this.world);
        this._confirming = false;
        this._notice = NOTHING_DONE;
    }

    protected override back(): void {
        if (this._confirming) this.leaveConfirmation(NOTHING_DONE);
        else this.close();
    }

    protected run({action, rowSteps, sideSteps}: PageInput): void {
        const panel = this.panel();
        if (panel === undefined) return;
        this.applySliderChanges();
        if (action !== undefined) this.choose(action, panel);
        this.moveFocus(this._confirming ? panel.confirmation : panel.choices, rowSteps);
        if (this._confirming) this.moveFocus(panel.confirmation, sideSteps);
        else this.stepFocused(sideSteps);
        this.show(panel);
    }

    private panel(): Readonly<ShopSettings> | undefined {
        return this._panels.tryGetSingleton(PANELS, INCLUDING_DISABLED)?.panel;
    }

    private choose(action: ShopMenuAction, panel: Readonly<ShopSettings>): void {
        switch (action) {
            case ShopMenuAction.ToggleTips:
                toggleCoaching(this.world);
                return;
            case ShopMenuAction.ToggleFullscreen:
                toggleFullscreen(this.world);
                return;
            case ShopMenuAction.ResetRecords:
                this._confirming = true;
                this.focusWithin(panel.confirmation);
                return;
            case ShopMenuAction.ConfirmReset:
                resetShopRecords(this.world);
                this.leaveConfirmation(RESET_DONE);
                return;
            case ShopMenuAction.CancelReset:
                this.leaveConfirmation(NOTHING_DONE);
                return;
        }
    }

    private leaveConfirmation(notice: string): void {
        this._confirming = false;
        this._notice = notice;
        this.focusWithin(this.panel()?.choices ?? NULL_ENTITY);
    }

    private show(panel: Readonly<ShopSettings>): void {
        showUiText(this.world, panel.title, this._confirming ? RESET_TITLE : SETTINGS_TITLE);
        setUiShown(this.world, panel.choices, !this._confirming);
        setUiShown(this.world, panel.confirmation, this._confirming);
        setUiShown(this.world, panel.fullscreen, fullscreenSwitchable(this.world));
        showUiText(this.world, panel.tips, switchText("Shop tips", shopCoachingOf(this.world).on));
        showUiText(this.world, panel.fullscreen, switchText("Fullscreen", isFullscreen(this.world)));
        showUiText(this.world, panel.notice, this._notice);
        const hint = this.entityManager.getComponent<ShopHintText>(panel.hint, ShopHintText), kind = this._confirming ? ShopHintKind.ConfirmReset : ShopHintKind.Settings;
        if (hint !== undefined && hint.hint !== kind) hint.hint = kind;
        this.showVolumes();
    }

    private stepFocused(steps: number): void {
        if (steps === NO_MENU_STEP) return;
        const action = enabledMenuActionOf(this.world, this.world.resources.getOrCreate(UiFocus).focused), volume = volumeOfAction(action);
        if (action === ShopMenuAction.ToggleTips) toggleCoaching(this.world);
        if (action === ShopMenuAction.ToggleFullscreen) toggleFullscreen(this.world);
        if (volume === undefined) return;
        this._volumeRows.stream(SLIDERS).consume(({row, slider}) => {
            if (row.volume === volume) setVolume(this.world, volume, steppedNumber(volumeOf(this.world, volume), steps, slider));
        });
    }

    private applySliderChanges(): void {
        const changes = this.world.resources.tryGet(UiEvents)?.of("change") ?? NO_CHANGES, entityManager = this.entityManager;
        for (let i = 0; i < changes.length; i++) {
            const target = changes[i].target;
            const row = entityManager.getComponent<ShopVolumeSlider>(target, ShopVolumeSlider), slider = entityManager.getComponent<UiSlider>(target, UiSlider);
            if (row !== undefined && slider !== undefined) setVolume(this.world, row.volume, slider.value);
        }
    }

    private showVolumes(): void {
        this._volumeRows.stream(VOLUME_ROWS).consume(({row, slider, label}) => {
            const value = volumeOf(this.world, row.volume), text = `${Math.round(value * PERCENT)}%`;
            if (slider.value === value && label.text === text) return Unchanged;
            slider.value = value;
            label.text = text;
            return undefined;
        });
    }
}
