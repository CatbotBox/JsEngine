import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {UiImage} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {SwarmConfig} from "../../../generated/config";
import {shipModelAt} from "../../flow/runOptions";
import {difficultySelectionLines, selectionPromptLines, shipSelectionLines, titleChoiceOf} from "../title/titleText";
import {ShipPreviewImages} from "../title/shipPreview";
import type {SwarmHud} from "./hudComponents";
import {paintLabel, showLabelText} from "./hudLabels";

const LINE_SEPARATOR = "\n";

export class HudTitleSelection {
    private _root: Entity = NULL_ENTITY;
    private _shipText: Entity = NULL_ENTITY;
    private _difficultyText: Entity = NULL_ENTITY;
    private _promptText: Entity = NULL_ENTITY;
    private _shipPreview: Entity = NULL_ENTITY;
    private _shown: boolean | undefined;

    public get root(): Entity {
        return this._root;
    }

    public bindTo(hud: SwarmHud | undefined): void {
        this._root = hud?.selection ?? NULL_ENTITY;
        this._shipText = hud?.shipText ?? NULL_ENTITY;
        this._difficultyText = hud?.difficultyText ?? NULL_ENTITY;
        this._promptText = hud?.promptText ?? NULL_ENTITY;
        this._shipPreview = hud?.shipPreview ?? NULL_ENTITY;
        this._shown = undefined;
    }

    public show(world: World, swarmConfig: SwarmConfig, hints: HudValues, quitArmed: boolean): void {
        const title = swarmConfig.hud.title, choice = titleChoiceOf(world, swarmConfig);
        paintLabel(world, this._shipText, choice.shipUnlocked ? title.color : title.lockedColor);
        showLabelText(world, this._shipText, shipSelectionLines(swarmConfig, choice, hints).join(LINE_SEPARATOR));
        paintLabel(world, this._difficultyText, choice.difficultyUnlocked ? title.color : title.lockedColor);
        showLabelText(world, this._difficultyText, difficultySelectionLines(swarmConfig, choice, hints).join(LINE_SEPARATOR));
        paintLabel(world, this._promptText, quitArmed || (choice.shipUnlocked && choice.difficultyUnlocked) ? title.color : title.lockedColor);
        showLabelText(world, this._promptText, selectionPromptLines(swarmConfig, choice, hints, quitArmed).join(LINE_SEPARATOR));
        const preview = world.entityManager.getComponent<UiImage>(this._shipPreview, UiImage);
        if (preview === undefined) return;
        const sprite = shipModelAt(swarmConfig, choice.ship).sprite, tint = choice.shipUnlocked ? WHITE_RGB : title.lockedTint;
        const image = sprite === undefined ? undefined : world.resources.getOrCreate(ShipPreviewImages).enlargedOf(sprite, title.shipPreviewScale);
        if (preview.image !== image) preview.image = image;
        if (preview.tint !== tint) preview.tint = tint;
    }

    public setShown(world: World, shown: boolean): void {
        if (this._root === NULL_ENTITY || shown === this._shown) return;
        this._shown = shown;
        commandBufferOf(world).setEnabledState(this._root, shown);
    }
}
