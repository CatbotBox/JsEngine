import type {Entity, World} from "@jsengine/engine/core";
import {WHITE_RGB} from "@jsengine/engine/rendering";
import {formatHudText, UI_SIZE_MODES, UiImage, UiSize} from "@jsengine/engine/ui";
import type {ShipModel, SwarmConfig} from "../../../generated/config";
import {difficultyAt, shipModelAt} from "../../flow/runOptions";
import {pixelsPerColumnIn} from "../look/uiSpace";
import {containedPreviewSize, shipPreviewImageOf} from "../title/shipPreview";
import {lockLines, shipStatFractions, titleChoiceOf} from "../title/titleText";
import type {TitleChoice} from "../title/titleText";
import {fillTrack} from "./fillBar";
import type {SwarmShipSelection} from "./hudPanelComponents";
import {paintButtonLabel, paintLabel, showLabelText, showOptionalLines} from "./hudLabels";

function showPicker(world: World, picker: Entity, description: Entity, text: string, descriptionText: string, unlocked: boolean, config: SwarmConfig): void {
    const {color, lockedColor} = config.hud.title;
    paintButtonLabel(world, picker, unlocked ? color : lockedColor);
    showLabelText(world, picker, text);
    paintLabel(world, description, unlocked ? config.hud.colors.dim : lockedColor);
    showLabelText(world, description, descriptionText);
}

function showPreview(world: World, nodes: SwarmShipSelection, config: SwarmConfig, ship: ShipModel, unlocked: boolean): void {
    const entities = world.entityManager, preview = entities.getComponent<UiImage>(nodes.shipPreview, UiImage), title = config.hud.title;
    if (preview === undefined) return;
    const tint = unlocked ? WHITE_RGB : title.lockedTint, image = shipPreviewImageOf(world, ship, title.shipPreviewScale);
    if (preview.image !== image) preview.image = image;
    if (preview.tint !== tint) preview.tint = tint;
    const frame = entities.getComponent<UiSize>(nodes.shipPreviewFrame, UiSize), size = entities.getComponent<UiSize>(nodes.shipPreview, UiSize);
    if (image === undefined || frame === undefined || size === undefined) return;
    const contained = containedPreviewSize(image, frame, title.shipPreviewScale, pixelsPerColumnIn(world, nodes.shipPreviewFrame));
    size.widthMode = UI_SIZE_MODES.fixed;
    size.heightMode = UI_SIZE_MODES.fixed;
    size.width = contained.width;
    size.height = contained.height;
}

function showStatBars(world: World, nodes: SwarmShipSelection, config: SwarmConfig, ship: ShipModel, unlocked: boolean): void {
    const fractions = shipStatFractions(config, ship), color = unlocked ? config.hud.colors.accent : config.hud.title.lockedColor;
    fillTrack(world, nodes.statTrack, nodes.livesFill, fractions.lives, color);
    fillTrack(world, nodes.statTrack, nodes.speedFill, fractions.speed, color);
    fillTrack(world, nodes.statTrack, nodes.fireRateFill, fractions.fireRate, color);
    fillTrack(world, nodes.statTrack, nodes.bombFill, fractions.bomb, color);
}

export function showTitleSelection(world: World, nodes: SwarmShipSelection, config: SwarmConfig): TitleChoice {
    const title = config.hud.title, choice = titleChoiceOf(world, config), ship = shipModelAt(config, choice.ship), difficulty = difficultyAt(config, choice.difficulty);
    showPicker(world, nodes.shipPicker, nodes.shipText, formatHudText(title.shipPickerFormat, {ship: ship.name}), ship.description, choice.shipUnlocked, config);
    showOptionalLines(world, nodes.shipLock, lockLines(config, choice.shipUnlocked, ship.unlock.hint));
    showStatBars(world, nodes, config, ship, choice.shipUnlocked);
    showPreview(world, nodes, config, ship, choice.shipUnlocked);
    showPicker(world, nodes.difficultyPicker, nodes.difficultyText, formatHudText(title.difficultyPickerFormat, {difficulty: difficulty.name}), difficulty.description, choice.difficultyUnlocked, config);
    showOptionalLines(world, nodes.difficultyLock, lockLines(config, choice.difficultyUnlocked, difficulty.unlock.hint));
    return choice;
}
