import type {EntityManager} from "../core";
import {Children} from "../translation/children";
import {Parent} from "../translation/parent";
import {UiLines} from "../ui/lines/uiLines";
import {UiLayout} from "../ui/node/uiLayout";
import {UiSize} from "../ui/node/uiSize";
import type {ShownSize} from "./worldViewScene";

const CLIPPED = true;

function fixedSize(size: ShownSize): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", width: size.width, heightMode: "fixed", height: size.height});
}

export function createLinesScene(entityManager: EntityManager, linesUnits: ShownSize, panelUnits: ShownSize): UiLines {
    const lines = new UiLines();
    const panelLayout = Object.assign(new UiLayout(), {align: "start", clip: CLIPPED});
    const panel = entityManager.createEntity("panel", [panelLayout, fixedSize(panelUnits)]);
    const drawn = entityManager.createEntity("lines", [lines, fixedSize(linesUnits)]);
    entityManager.addComponent(panel, new Children(drawn));
    entityManager.addComponent(drawn, new Parent(panel));
    return lines;
}
