import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {InputDevice} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudLines, formatHudText, UiBox, UiLayout, UiSize, writeUiText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {AugmentChoiceBanner, ControlHints} from "../../../generated/resources";
import {picksOf} from "../../augments/augmentPicks";
import {augmentChoiceKeyFor} from "../../input/controlHints";
import {SwarmUiFit} from "../look/lookComponents";
import {Arrangement} from "../look/panelLayout";
import {drawsInCells, uiRootOf, uiSpaceOf, uncoveredWidthPxOf} from "../look/uiSpace";
import {augmentCardsLayout} from "./augmentCardsLayout";
import type {AugmentCardsLayout} from "./augmentCardsLayout";
import {augmentCardsIn, SwarmAugmentCard, SwarmAugmentChoice} from "./hudPanelComponents";
import {showNode} from "./hudLabels";
import type {HudFrame} from "./hudValues";
import {bombEarnedLines} from "./waveBanner";

const NO_REROLLS = 0;
const CARD_FRAME_COLUMNS = 4;
const NO_GAP = 0;
const PANEL_GAP = 1;
const LINE_SEPARATOR = "\n";

function setColumns(world: World, entity: Entity, columns: number): void {
    const size = world.entityManager.getComponent<UiSize>(entity, UiSize);
    if (size !== undefined && size.width !== columns) size.width = columns;
}

function setHoverHighlight(world: World, card: Entity, device: InputDevice): void {
    const box = world.entityManager.getComponent<UiBox>(card, UiBox);
    if (box === undefined) return;
    const highlight = device === InputDevice.Keyboard ? box.pressedBorderColor : TextColor.DEFAULT;
    if (box.hoveredBorderColor !== highlight) box.hoveredBorderColor = highlight;
}

function arrangeNodes(world: World, parent: Entity, arrangement: Arrangement): void {
    const layout = world.entityManager.getComponent<UiLayout>(parent, UiLayout);
    if (layout === undefined || layout.direction === arrangement) return;
    layout.direction = arrangement;
    layout.gap = arrangement === Arrangement.Row ? PANEL_GAP : NO_GAP;
}

export class AugmentChoiceView {
    private _root: Entity = NULL_ENTITY;

    public bindTo(root: Entity): void {
        this._root = root;
    }

    public setShown(world: World, shown: boolean): void {
        showNode(world, this._root, shown);
    }

    public show(world: World, frame: HudFrame, values: HudValues, hints: ControlHints, device: InputDevice): void {
        const nodes = world.entityManager.getComponent<SwarmAugmentChoice>(this._root, SwarmAugmentChoice);
        if (nodes === undefined) return;
        const swarmConfig = frame.swarmConfig, state = frame.state, banner = swarmConfig.hud.augmentChoice;
        const choiceValues = {...values, skipBombs: swarmConfig.augments.skipBombs};
        const write = (entity: Entity, lines: readonly string[]): void => writeUiText(world, entity, lines.join(LINE_SEPARATOR));
        const {cardColumns, headArrangement} = this.arrange(world, nodes, banner);
        write(nodes.title, formatHudLines(banner.lines, choiceValues));
        write(nodes.note, [...bombEarnedLines(swarmConfig, state, values), ...formatHudLines(banner.noteLines, choiceValues)]);
        augmentCardsIn(nodes).forEach((entity, choice) => {
            const index = state.augmentChoices[choice], augment = index === undefined ? undefined : swarmConfig.augments.list[index];
            showNode(world, entity, augment !== undefined);
            const card = world.entityManager.getComponent<SwarmAugmentCard>(entity, SwarmAugmentCard);
            if (card === undefined || index === undefined || augment === undefined) return;
            writeUiText(world, card.key, formatHudText(banner.keyFormat, {key: augmentChoiceKeyFor(hints, device, choice)}));
            writeUiText(world, card.name, augment.name);
            writeUiText(world, card.owned, formatHudText(banner.ownedFormat, {owned: picksOf(frame.ownedPicks, index)}));
            writeUiText(world, card.upside, formatHudText(banner.upsideFormat, {upside: augment.upside}));
            writeUiText(world, card.downside, formatHudText(banner.downsideFormat, {downside: augment.downside}));
            arrangeNodes(world, card.head, headArrangement);
            setHoverHighlight(world, entity, device);
            setColumns(world, entity, cardColumns);
            setColumns(world, card.upside, cardColumns - CARD_FRAME_COLUMNS);
            setColumns(world, card.downside, cardColumns - CARD_FRAME_COLUMNS);
        });
        write(nodes.reroll, formatHudLines(state.rerolls > NO_REROLLS ? banner.rerollLines : banner.noRerollLines, choiceValues));
        write(nodes.prompt, formatHudLines(banner.promptLines, choiceValues));
    }

    private arrange(world: World, nodes: SwarmAugmentChoice, banner: AugmentChoiceBanner): AugmentCardsLayout {
        const entities = world.entityManager, uiRoot = uiRootOf(world, this._root);
        const arranged = augmentCardsLayout(world, banner, uiSpaceOf(world, uiRoot), uncoveredWidthPxOf(world, uiRoot));
        const fit = entities.getComponent<SwarmUiFit>(this._root, SwarmUiFit);
        if (fit !== undefined) {
            fit.columns = arranged.columns;
            fit.rows = arranged.rows;
        }
        const gap = drawsInCells(world) ? NO_GAP : PANEL_GAP, panel = entities.getComponent<UiLayout>(this._root, UiLayout);
        arrangeNodes(world, nodes.cards, arranged.arrangement);
        if (panel !== undefined && panel.gap !== gap) {
            panel.gap = gap;
            panel.paddingTop = gap;
            panel.paddingBottom = gap;
        }
        return arranged;
    }
}
