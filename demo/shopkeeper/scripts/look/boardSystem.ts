import {NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {Parent} from "@jsengine/engine/translation";
import {UI_LOOKS, UiButton, UiDrawListSystem, UiImage, UiLayoutSystem, uiLookOf, UiRect, UiSize} from "@jsengine/engine/ui";
import {boxPaintOf, installUiBoxPaint, UI_HAIRLINE_EDGES} from "@jsengine/engine/ui/boxPaint";
import {ShopConfig} from "../../generated/resources";
import {BoardSide, ShopBoard} from "../components";
import {boardPicture} from "./boardPicture";

const BOARDS = {read: {board: ShopBoard}, optional: {parent: Parent}, write: {image: UiImage, size: UiSize}};
const WHOLE_PICTURE = 0;
const NO_WIDTH = 0;

function show(image: UiImage, size: UiSize, picture: SpriteImage, width: number, height: number): boolean {
    if (image.image === picture && size.width === width && size.height === height) return false;
    image.image = picture;
    size.width = width;
    size.height = height;
    return true;
}

export class ShopBoardSystem extends System {
    private readonly _boards = this.createEntityQuery([ShopBoard, UiImage, UiSize]);
    private readonly _pictures = new Map<SpriteImage, Map<string, SpriteImage>>();
    private _layout!: UiLayoutSystem;
    private _outlined = false;

    protected override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireAnyForUpdate(this._boards);
        this._layout = this.world.getOrCreateSystem(UiLayoutSystem);
    }

    onUpdate(): void {
        if (uiLookOf(this.world) !== UI_LOOKS.window) return;
        this.outlineButtons();
        let resized = false;
        this._boards.stream(BOARDS).consume(({board, parent, image, size}) => {
            if (!this.fit(board, parent?.entity ?? NULL_ENTITY, image, size)) return Unchanged;
            resized = true;
            return undefined;
        });
        if (resized) this._layout.update();
    }

    private fit({side, picture, cornerPx}: Readonly<ShopBoard>, host: Entity, image: UiImage, size: UiSize): boolean {
        if (picture === undefined) return false;
        if (cornerPx === WHOLE_PICTURE) return show(image, size, picture, picture.widthUnits, picture.heightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH);
        const rect = this.entityManager.exists(host) ? this.entityManager.getComponent<UiRect>(host, UiRect) : undefined;
        if (rect === undefined || rect.width <= NO_WIDTH) return false;
        const widthPx = Math.round(rect.width * picture.pixelsPerUnit), heightPx = Math.round(rect.height * SCREEN_UNIT_HEIGHT_PER_WIDTH * picture.pixelsPerUnit);
        const shown = this.pictureOf(picture, side, cornerPx, widthPx, heightPx), acrossTop = side === BoardSide.Top || side === BoardSide.Bottom;
        return show(image, size, shown, acrossTop ? rect.width : shown.widthUnits, shown.heightUnits / SCREEN_UNIT_HEIGHT_PER_WIDTH);
    }

    private pictureOf(source: SpriteImage, side: BoardSide, cornerPx: number, widthPx: number, heightPx: number): SpriteImage {
        let sizes = this._pictures.get(source);
        if (sizes === undefined) this._pictures.set(source, sizes = new Map());
        const key = `${side} ${widthPx}x${heightPx}`;
        let picture = sizes.get(key);
        if (picture === undefined) sizes.set(key, picture = boardPicture(source, side, cornerPx, widthPx, heightPx));
        return picture;
    }

    private outlineButtons(): void {
        if (this._outlined) return;
        const {px, color, focusedColor} = this.world.resources.get(ShopConfig).buttonOutline;
        installUiBoxPaint(this.world, [{type: UiButton, paint: boxPaintOf({hairlineEdges: UI_HAIRLINE_EDGES.all, hairlinePx: px, hairlineColor: color, focusedHairlineColor: focusedColor})}]);
        this._outlined = true;
    }
}
