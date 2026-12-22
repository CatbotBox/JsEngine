import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {UiImage} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {SwarmConfig} from "../../../generated/config";
import {shipModelAt} from "../../flow/runOptions";
import {difficultyDetailLines, difficultyPickerText, selectionPromptLines, shipDetailLines, shipPickerText, titleChoiceOf} from "../title/titleText";
import {ShipPreviewImages} from "../title/shipPreview";
import type {SwarmHud} from "./hudComponents";
import {paintButtonLabel, paintLabel, showLabelText} from "./hudLabels";

const LINE_SEPARATOR = "\n";

export class HudTitleSelection {
    private _root: Entity = NULL_ENTITY;
    private _shipPicker: Entity = NULL_ENTITY;
    private _shipText: Entity = NULL_ENTITY;
    private _difficultyPicker: Entity = NULL_ENTITY;
    private _difficultyText: Entity = NULL_ENTITY;
    private _promptText: Entity = NULL_ENTITY;
    private _shipPreview: Entity = NULL_ENTITY;
    private _shown: boolean | undefined;
    private _promptShown: boolean | undefined;

    public get root(): Entity {
        return this._root;
    }

    public bindTo(hud: SwarmHud | undefined): void {
        this._root = hud?.selection ?? NULL_ENTITY;
        this._shipPicker = hud?.shipPicker ?? NULL_ENTITY;
        this._shipText = hud?.shipText ?? NULL_ENTITY;
        this._difficultyPicker = hud?.difficultyPicker ?? NULL_ENTITY;
        this._difficultyText = hud?.difficultyText ?? NULL_ENTITY;
        this._promptText = hud?.promptText ?? NULL_ENTITY;
        this._shipPreview = hud?.shipPreview ?? NULL_ENTITY;
        this._shown = undefined;
        this._promptShown = undefined;
    }

    public show(world: World, swarmConfig: SwarmConfig, hints: HudValues, quitArmed: boolean, startsOnConfirm: boolean): void {
        const title = swarmConfig.hud.title, choice = titleChoiceOf(world, swarmConfig);
        const shipColor = choice.shipUnlocked ? title.color : title.lockedColor, difficultyColor = choice.difficultyUnlocked ? title.color : title.lockedColor;
        paintButtonLabel(world, this._shipPicker, shipColor);
        showLabelText(world, this._shipPicker, shipPickerText(swarmConfig, choice));
        paintLabel(world, this._shipText, shipColor);
        showLabelText(world, this._shipText, shipDetailLines(swarmConfig, choice).join(LINE_SEPARATOR));
        paintButtonLabel(world, this._difficultyPicker, difficultyColor);
        showLabelText(world, this._difficultyPicker, difficultyPickerText(swarmConfig, choice));
        paintLabel(world, this._difficultyText, difficultyColor);
        showLabelText(world, this._difficultyText, difficultyDetailLines(swarmConfig, choice).join(LINE_SEPARATOR));
        paintLabel(world, this._promptText, quitArmed || (choice.shipUnlocked && choice.difficultyUnlocked) ? title.color : title.lockedColor);
        showLabelText(world, this._promptText, selectionPromptLines(swarmConfig, choice, hints, quitArmed, startsOnConfirm).join(LINE_SEPARATOR));
        const preview = world.entityManager.getComponent<UiImage>(this._shipPreview, UiImage);
        if (preview === undefined) return;
        const sprite = shipModelAt(swarmConfig, choice.ship).sprite, tint = choice.shipUnlocked ? WHITE_RGB : title.lockedTint;
        const image = sprite === undefined ? undefined : world.resources.getOrCreate(ShipPreviewImages).enlargedOf(sprite, title.shipPreviewScale);
        if (preview.image !== image) preview.image = image;
        if (preview.tint !== tint) preview.tint = tint;
    }

    public setShown(world: World, selectionShown: boolean, promptShown: boolean): void {
        const buffer = commandBufferOf(world);
        if (this._root !== NULL_ENTITY && selectionShown !== this._shown) {
            this._shown = selectionShown;
            buffer.setEnabledState(this._root, selectionShown);
        }
        if (this._promptText !== NULL_ENTITY && promptShown !== this._promptShown) {
            this._promptShown = promptShown;
            buffer.setEnabledState(this._promptText, promptShown);
        }
    }
}
