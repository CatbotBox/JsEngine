import type {Entity, EntityManager} from "../core";
import {Children} from "../translation/children";
import {Parent} from "../translation/parent";
import type {TextColor} from "../rendering/textColor";
import {UiBox} from "../ui/node/uiBox";
import {UiLayout} from "../ui/node/uiLayout";
import {UiSize} from "../ui/node/uiSize";
import {UiSortOrder} from "../ui/node/uiSortOrder";
import {UiWorldView} from "../ui/node/uiWorldView";
import type {UiWorldViewSource} from "../ui/node/uiWorldViewSource";

const CLIPPED = true;
const UNCLIPPED = false;
const OVERLAY_SORT_ORDER = 1;

export interface ShownSize {
    readonly width: number;
    readonly height: number;
}

export class RecordingWorldViewSource implements UiWorldViewSource {
    public frame: unknown = undefined;
    public frameNumber = 0;
    public shown: ShownSize | undefined;
    public hides = 0;
    public framesShown = 0;
    private readonly _newFrameListeners = new Set<() => void>();

    public get newFrameWatchers(): number {
        return this._newFrameListeners.size;
    }

    public onNewFrame(listener: () => void): () => void {
        const entry = (): void => listener();
        this._newFrameListeners.add(entry);
        return () => {
            this._newFrameListeners.delete(entry);
        };
    }

    public show(width: number, height: number): void {
        this.shown = {width, height};
    }

    public hide(): void {
        this.shown = undefined;
        this.hides++;
    }

    public frameShown(): void {
        this.framesShown++;
    }

    public present(frame: unknown): void {
        this.frame = frame;
        this.frameNumber++;
        for (const listener of [...this._newFrameListeners]) listener();
    }
}

export interface WorldViewScene {
    readonly panel: Entity;
    readonly view: Entity;
}

function fixedSize(widthUnits: number, heightUnits: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = widthUnits;
    size.heightMode = "fixed";
    size.height = heightUnits;
    return size;
}

function startLayout(clip: boolean): UiLayout {
    const layout = new UiLayout();
    layout.align = "start";
    layout.clip = clip;
    return layout;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

export function createWorldViewScene(entityManager: EntityManager, source: UiWorldViewSource, viewUnits: ShownSize, panelUnits: ShownSize, panelBackgroundOrNone?: TextColor): WorldViewScene {
    const root = entityManager.createEntity("root", [startLayout(UNCLIPPED)]);
    const panelBox = new UiBox();
    if (panelBackgroundOrNone !== undefined) panelBox.background = panelBackgroundOrNone;
    const panel = entityManager.createEntity("panel", [startLayout(CLIPPED), fixedSize(panelUnits.width, panelUnits.height), panelBox]);
    const view = entityManager.createEntity("view", [Object.assign(new UiWorldView(), {source}), fixedSize(viewUnits.width, viewUnits.height)]);
    attach(entityManager, root, [panel]);
    attach(entityManager, panel, [view]);
    return {panel, view};
}

export function createOverlay(entityManager: EntityManager, sizeUnits: ShownSize, background: TextColor): Entity {
    const order = new UiSortOrder();
    order.order = OVERLAY_SORT_ORDER;
    const box = new UiBox();
    box.background = background;
    return entityManager.createEntity("overlay", [order, startLayout(UNCLIPPED), fixedSize(sizeUnits.width, sizeUnits.height), box]);
}
