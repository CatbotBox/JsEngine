import {EntityQuery} from "../../../src/engine/core";
import type {Entity, World} from "../../../src/engine/core";
import {UiSize, UiText} from "../../../src/engine/ui";
import {SwarmHud, SwarmHudVitals} from "../../../demo/swarm/scripts/ui/hud/hudComponents";
import {SwarmAugmentCard, SwarmShipSelection} from "../../../demo/swarm/scripts/ui/hud/hudPanelComponents";

const NO_TEXT = "";
const CARD_TEXT_SEPARATOR = "\n";
const NO_COLUMNS = 0;

export function hudOf(world: World): SwarmHud | undefined {
    const query = new EntityQuery(world, [SwarmHud]), hud = query.tryGetSingleton({hud: SwarmHud})?.hud;
    query.dispose();
    return hud;
}

export function hudVitalsOf(world: World): SwarmHudVitals | undefined {
    const query = new EntityQuery(world, [SwarmHudVitals]), vitals = query.tryGetSingleton({vitals: SwarmHudVitals})?.vitals;
    query.dispose();
    return vitals;
}

export function augmentCardTexts(world: World): readonly string[] {
    const cards = new EntityQuery(world, [SwarmAugmentCard]), texts: string[] = [];
    cards.stream({read: {card: SwarmAugmentCard}}).forEach(({card}) => {
        texts.push([card.name, card.upside, card.downside].map(node => nodeText(world, node)).join(CARD_TEXT_SEPARATOR));
    });
    cards.dispose();
    return texts;
}

export function shipSelectionOf(world: World): SwarmShipSelection | undefined {
    const hud = hudOf(world);
    return hud === undefined ? undefined : world.entityManager.getComponent<SwarmShipSelection>(hud.selection, SwarmShipSelection);
}

export function nodeText(world: World, node: Entity): string {
    return world.entityManager.getComponent<UiText>(node, UiText)?.text ?? NO_TEXT;
}

export function nodeColumns(world: World, node: Entity): number {
    return world.entityManager.getComponent<UiSize>(node, UiSize)?.width ?? NO_COLUMNS;
}

export function filledColumns(world: World, track: Entity, fraction: number): number {
    return Math.ceil(nodeColumns(world, track) * fraction);
}

export function showsBossBar(world: World, name: string, hitPoints: number, maxHitPoints: number): boolean {
    const hud = hudOf(world);
    return hud !== undefined && world.entityManager.isEnabled(hud.bossBar) && nodeText(world, hud.bossName) === name
        && nodeColumns(world, hud.bossFill) === filledColumns(world, hud.bossTrough, hitPoints / maxHitPoints);
}

export function shownStatColumns(world: World): readonly number[] {
    const nodes = shipSelectionOf(world);
    return nodes === undefined ? [] : [nodes.livesFill, nodes.speedFill, nodes.fireRateFill, nodes.bombFill].map(fill => nodeColumns(world, fill));
}
