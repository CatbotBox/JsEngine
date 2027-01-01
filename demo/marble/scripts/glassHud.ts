import {NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {Camera, Color, SCREEN_UNIT_HEIGHT_PER_WIDTH, ScreenSize} from "@jsengine/engine/rendering";
import {requirePrefab, SpawnedPiece} from "@jsengine/engine/scene";
import {UI_LOOKS, UiImage, uiLookOf, UiOffset, UiText} from "@jsengine/engine/ui";
import {MarbleConfig, MarblePhase, MarbleState, MarbleUiStyle} from "../generated/resources";
import {GemPickupSystem} from "./gems";
import {HudBannerPill, HudBesidePause, HudValue, HudValueKind, HudValues} from "./hudValues";
import {MarbleHudSystem} from "./marbleHud";
import {MarbleLookPartSystem} from "./lookParts";
import {medalPictureNameOf, medalTintOf} from "./medalPictures";
import {MarbleUiPictureSystem, UiPicture} from "./uiPictures";

const STYLE_FILE = "assets/uiStyle.asset.json";
const HUD_PREFAB_FIELD = "MarbleUiStyle.hud.prefab";
const NO_TEXT = "";
const TEXT_ROWS = {read: {hud: HudValue}, write: {label: UiText}};
const ICON_ROWS = {read: {hud: HudValue}, write: {icon: UiImage, picture: UiPicture}};
const PILL_ROWS = {read: {pill: HudBannerPill}};
const BESIDE_PAUSE_ROWS = {read: {beside: HudBesidePause}, write: {offset: UiOffset}};
const CAMERA = {screenSize: ScreenSize};
const WITH_DISABLED = {includeDisabled: true} as const;
const WITH_DISABLED_ENTITIES = {includeDisabled: true, includeEntity: true} as const;

type ValueRow = Readonly<Pick<HudValue, "value">>;

interface IconRow {
    readonly entity: Entity;
    readonly hud: ValueRow;
    readonly icon: UiImage;
    readonly picture: UiPicture;
}

export class MarbleGlassHudSystem extends System {
    private readonly _labels = this.createEntityQuery([HudValue, UiText]);
    private readonly _icons = this.createEntityQuery([HudValue, UiImage, UiPicture]);
    private readonly _iconsToToggle: Entity[] = [];
    private readonly _pills = this.createEntityQuery([HudBannerPill]);
    private readonly _besidePause = this.createEntityQuery([HudBesidePause, UiOffset]);
    private readonly _cameras = this.createEntityQuery([Camera, ScreenSize]);
    private readonly _values = new HudValues();
    private readonly _hud = new SpawnedPiece(this, "glassHud");
    private _pill: Entity = NULL_ENTITY;
    private _medalTint = Color.WHITE;
    private _gemTint = Color.WHITE;

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleHudSystem, GemPickupSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MarbleLookPartSystem, MarbleUiPictureSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireResourceForUpdate(MarbleUiStyle);
    }

    onUpdate(): void {
        if (uiLookOf(this.world) !== UI_LOOKS.window) return;
        const resources = this.world.resources, state = resources.get(MarbleState), style = resources.get(MarbleUiStyle), entities = this.world.entityManager;
        if (state.phase === MarblePhase.Title) this._hud.destroy();
        if (state.phase !== MarblePhase.Playing && state.phase !== MarblePhase.Won) return;
        if (!this._hud.exists) {
            this._hud.spawn(requirePrefab(style.hud.prefab, HUD_PREFAB_FIELD, STYLE_FILE));
            return;
        }
        this._values.read(this.world);
        this._medalTint = medalTintOf(resources.get(MarbleConfig), style, this._values.targetMedal);
        this._gemTint = this._values.gemsFound ? Color.WHITE : style.emptyIconTint;
        this._labels.stream(TEXT_ROWS, WITH_DISABLED).consume(this.writeLabel);
        this._iconsToToggle.length = 0;
        this._icons.stream(ICON_ROWS, WITH_DISABLED_ENTITIES).consume(this.writeIcon);
        for (const icon of this._iconsToToggle) entities.setEnabledState(icon, !entities.isEnabled(icon));
        this.clearPauseButton();
        this.showPill(this._values.texts.get(HudValueKind.Banner) !== NO_TEXT);
    }

    private clearPauseButton(): void {
        const hasPauseButton = lastInputDeviceOf(this.world) === InputDevice.Touch && this.isSideways();
        this._besidePause.stream(BESIDE_PAUSE_ROWS, WITH_DISABLED).consume(({beside, offset}) => {
            const x = hasPauseButton ? beside.xOnTouch : beside.x;
            if (offset.x === x) return Unchanged;
            offset.x = x;
            return undefined;
        });
    }

    private isSideways(): boolean {
        const screen = this._cameras.tryGetSingleton(CAMERA)?.screenSize;
        return screen !== undefined && screen.x >= screen.y * SCREEN_UNIT_HEIGHT_PER_WIDTH;
    }

    private showPill(shown: boolean): void {
        this._pill = NULL_ENTITY;
        this._pills.stream(PILL_ROWS, WITH_DISABLED_ENTITIES).consume(this.findPill);
        if (this._pill !== NULL_ENTITY && this.entityManager.isEnabled(this._pill) !== shown) this.entityManager.setEnabledState(this._pill, shown);
    }

    private readonly findPill = ({entity}: {entity: Entity}): void => {
        this._pill = entity;
    };

    private readonly writeLabel = ({hud, label}: {hud: ValueRow; label: UiText}): typeof Unchanged | undefined => {
        const text = this._values.texts.get(hud.value) ?? NO_TEXT, color = this._values.colors.get(hud.value) ?? label.foreground;
        if (label.text === text && label.foreground === color) return Unchanged;
        label.text = text;
        label.foreground = color;
        return undefined;
    };

    private readonly writeIcon = ({entity, hud, icon, picture}: IconRow): typeof Unchanged | undefined => {
        const isMedal = hud.value === HudValueKind.TargetMedal, tint = isMedal ? this._medalTint : this._gemTint;
        if (isMedal && this.entityManager.isEnabled(entity) === this._values.inMarathon) this._iconsToToggle.push(entity);
        const name = isMedal ? medalPictureNameOf(this._values.targetMedal) : picture.picture;
        if (icon.tint === tint && picture.picture === name) return Unchanged;
        icon.tint = tint;
        picture.picture = name;
        return undefined;
    };
}
