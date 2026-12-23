import type {Entity, World} from "@jsengine/engine/core";
import {destroyWithDescendants, setParent} from "@jsengine/engine/translation";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {UI_HIT_TEST_MODES, UI_IMAGE_FITS, UiFocus, UiFocusable, UiHitTest, UiImage, UiInteractable, UiLayout, UiRect, UiSize} from "@jsengine/engine/ui";
import {readerLookOf} from "../look/readerLook";
import {drawsShapes, readerMetricsOf} from "../look/readerMetrics";
import {textWidthOf} from "../look/textWidth";
import {fixedSize, NO_SIZE, UiNodes} from "../look/uiNodes";
import type {PlacedExample} from "../page/pageBuilder";
import {resizeNode, setShown} from "../shell/shellSize";
import {ExampleSlot, HoldsTouch} from "./components";
import type {ViewSize} from "./exampleRun";
import {pictureFinderOf} from "./pictures";
import {StageExample} from "./stageExample";
import type {StageMeasures} from "./stageMeasures";
import {buildStagePanel} from "./stagePanel";
import type {StagePanel} from "./stagePanel";

const SHADE_OPACITY = 0.6;
const BLACK_PIXEL = new Uint8Array([0, 0, 0, 255]);
const SHADE_IMAGE = SpriteImage.fromPixels(1, 1, BLACK_PIXEL);
const SIDES = 2;
const FOCUS_BY_POINTER = false;

interface SlotFit {
    readonly measures: StageMeasures;
    readonly key: string;
}

export class StageSlot {
    public readonly example: StageExample;
    public readonly entity: Entity;
    public readonly frame: Entity;
    public readonly marks: Entity;
    public panel!: StagePanel;
    private readonly _picture: Entity;
    private readonly _shade: Entity;
    private readonly _nodes: UiNodes;
    private _place: Entity;
    private _fit: SlotFit | undefined;

    public constructor(private readonly world: World, place: Entity, private readonly placed: PlacedExample) {
        const {entityManager} = world, {marker, alt, picturePath} = placed;
        const nodes = this._nodes = new UiNodes(entityManager, readerMetricsOf(world), drawsShapes(world));
        const controls = marker.fields.map(({component, field}) => `${component}.${field}`);
        this._place = place;
        this.entity = nodes.create("example slot", place, [
            Object.assign(new ExampleSlot(), {project: marker.folder, controls, alt, picturePath}), Object.assign(new UiLayout(), {direction: "column"}), new UiSize(),
        ]);
        this.frame = nodes.create("stage", this.entity, [new UiLayout(), new UiInteractable(), new UiFocusable(), new HoldsTouch(), fixedSize(NO_SIZE.columns, NO_SIZE.rows)]);
        this._picture = nodes.layer(this.frame, "example picture", NO_SIZE, [new UiImage()]);
        const views = nodes.layer(this.frame, "example views", NO_SIZE, []);
        this._shade = nodes.layer(this.frame, "stage shade", NO_SIZE, [Object.assign(new UiImage(), {image: SHADE_IMAGE, fit: UI_IMAGE_FITS.stretch, opacity: SHADE_OPACITY}), Object.assign(new UiHitTest(), {mode: UI_HIT_TEST_MODES.never})]);
        this.marks = nodes.marks(this.frame, "stage marks");
        this.example = new StageExample(world, marker.folder, controls, views);
    }

    public fit(place: Entity, measures: StageMeasures, room: ViewSize): void {
        const {world} = this, key = JSON.stringify([measures, room, readerLookOf(world).theme]);
        if (place !== this._place) setParent(world.entityManager, this.entity, place);
        this._place = place;
        if (key === this._fit?.key) return;
        this._fit = {measures, key};
        const {view} = measures, metrics = readerMetricsOf(world);
        this.resizeSlot(measures, room);
        for (const node of [this.frame, this._picture, this._shade]) resizeNode(world, node, view.columns, view.rows);
        this.drawPicture(view);
        this._nodes.move(this.marks, {x: -metrics.frameColumns, y: -metrics.frameRows});
        resizeNode(world, this.marks, view.columns + SIDES * metrics.frameColumns, view.rows + SIDES * metrics.frameRows);
        this.example.resize(view);
        if (this.panel !== undefined) destroyWithDescendants(world, world.entityManager, this.panel.entity);
        this.panel = buildStagePanel({world, nodes: this._nodes, metrics, widthOf: textWidthOf(world), measures, controls: this.example.controls}, this.entity);
    }

    public show(isShown: boolean): void {
        setShown(this.world, this.entity, isShown);
    }

    public get viewSize(): ViewSize {
        return this._fit!.measures.view;
    }

    public get visiblePart(): number {
        const {entityManager} = this.world, rect = entityManager.getComponent<UiRect>(this.frame, UiRect);
        if (rect === undefined || rect.height === 0 || !entityManager.isEnabled(this.entity)) return 0;
        return Math.max(0, Math.min(rect.y + rect.height, rect.clipBottom) - Math.max(rect.y, rect.clipTop)) / rect.height;
    }

    public get hasKeys(): boolean {
        const {run} = this.example;
        return run !== undefined && this.world.resources.getOrCreate(UiFocus).focused === run.view;
    }

    public giveKeys(): void {
        const {run} = this.example;
        if (run !== undefined) this.world.resources.getOrCreate(UiFocus).focus(run.view, FOCUS_BY_POINTER);
    }

    public startAgain(): void {
        const {hasKeys} = this;
        this.example.startAgain(this.viewSize);
        if (hasKeys) this.giveKeys();
    }

    public update(isSeen: boolean): void {
        const {example, world} = this;
        if (isSeen && example.run === undefined && example.problem === undefined) example.start(this.viewSize);
        example.update(isSeen);
        setShown(world, this._picture, !example.hasPicture);
        setShown(world, this._shade, example.problem !== undefined && example.hasPicture);
    }

    public rest(): void {
        this.example.update(false);
    }

    public end(): void {
        const {world} = this;
        this.example.end();
        if (world.entityManager.exists(this.entity)) destroyWithDescendants(world, world.entityManager, this.entity);
    }

    private resizeSlot({room: {isBesideText, columns}}: StageMeasures, room: ViewSize): void {
        const size = this.world.entityManager.getComponent<UiSize>(this.entity, UiSize)!;
        Object.assign(size, isBesideText ? {widthMode: "fixed", width: room.columns, heightMode: "fixed", height: room.rows} : {widthMode: "fixed", width: columns, heightMode: "fit"});
    }

    private drawPicture(view: ViewSize): void {
        const image = pictureFinderOf(this.world)(this.placed.picturePath);
        if (image !== undefined) this.world.entityManager.setComponent(this._picture, this._nodes.imageOf(image, view));
    }
}
