import {ComponentType, System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {Camera} from "../../rendering/camera";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {ScreenSize} from "../../rendering/screenSize";
import {untrackedComponentOf} from "../../scene/sceneHierarchy";
import {borderInsetOf} from "../layout/flexStyle";
import {UiBox} from "../node/uiBox";
import {UiLayout} from "../node/uiLayout";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiOffset} from "../node/uiOffset";
import {UI_POPUP_SIDE_PLACEMENTS, UiPopup} from "./uiPopup";
import {placePopupAtPoint, placePopupRightOf, UiPopupAnchorBox, UiPopupPosition} from "./uiPopupPlacement";
import {UiRect} from "../node/uiRect";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiPopupChainSystem} from "./uiPopupChain";
import {UiPopupPlacementSystem} from "./uiPopupPlacementSystem";
import type {SystemCtor} from "../../core/system";

const OFFSET_ANCHOR = 0;
const NO_PADDING = 0;

export class UiPopupSidePlacementSystem extends System {
    private readonly _popups = this.createEntityQuery([UiPopup, UiRect, UiOffset]);
    private readonly _cameras = this.createEntityQuery([Camera, ScreenSize]);
    private readonly _anchor = new UiPopupAnchorBox();
    private readonly _position = new UiPopupPosition();
    private _layout!: UiLayoutSystem;
    private _tree!: UiTreeIndex;
    private _screenWidth = 0;
    private _screenHeight = 0;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem, UiPopupPlacementSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiDrawListSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._popups);
        this._layout = this.world.getOrCreateSystem(UiLayoutSystem);
    }

    onUpdate() {
        const camera = this._cameras.tryGetSingleton({screenSize: ScreenSize});
        const tree = this.world.resources.tryGet(UiTreeIndex);
        if (camera === undefined || tree === undefined) return;
        this._tree = tree;
        this._screenWidth = camera.screenSize.x;
        this._screenHeight = camera.screenSize.y;
        let moved = false;
        this._popups.stream({read: {popup: UiPopup, rect: UiRect}, write: {offset: UiOffset}}, {includeEntity: true})
            .consume(({entity, popup, rect, offset}) => {
                if (!this.place(entity, popup, rect, offset)) return Unchanged;
                moved = true;
                return undefined;
            });
        if (moved) this._layout.update();
    }

    private place(entity: Entity, popup: Readonly<UiPopup>, rect: Readonly<UiRect>, offset: UiOffset): boolean {
        const atPoint = popup.placement === UI_POPUP_SIDE_PLACEMENTS.point;
        if (!atPoint && popup.placement !== UI_POPUP_SIDE_PLACEMENTS.rightOf) return false;
        const tree = this._tree;
        const popupNode = tree.indexOf(entity);
        if (popupNode === NOT_IN_TREE) return false;
        const popupScale = tree.scaleOf(popupNode);
        const screenWidth = this._screenWidth / popupScale, screenHeight = this._screenHeight / popupScale;
        if (atPoint) return this.moveTo(offset, placePopupAtPoint(popup.pointX, popup.pointY, rect.width, rect.height, screenWidth, screenHeight, this._position));
        if (!this.boxAnchor(popup.anchor, popupScale)) return false;
        const contentTop = this.contentTopInsetOf(entity);
        this._anchor.top -= contentTop;
        this._anchor.bottom -= contentTop;
        return this.moveTo(offset, placePopupRightOf(this._anchor, rect.width, rect.height, screenWidth, screenHeight, this._position));
    }

    private contentTopInsetOf(entity: Entity): number {
        const box = untrackedComponentOf<UiBox>(this.world, entity, ComponentType.of(UiBox));
        const layout = untrackedComponentOf<UiLayout>(this.world, entity, ComponentType.of(UiLayout));
        return borderInsetOf(box) + (layout?.paddingTop ?? NO_PADDING);
    }

    private boxAnchor(anchorEntity: Entity, popupScale: number): boolean {
        const tree = this._tree;
        const anchorNode = tree.indexOf(anchorEntity);
        if (anchorNode === NOT_IN_TREE) return false;
        const anchorRect = untrackedComponentOf<UiRect>(this.world, anchorEntity, ComponentType.of(UiRect))!;
        const toPopupUnits = tree.scaleOf(anchorNode) / popupScale;
        const anchor = this._anchor;
        anchor.left = anchorRect.x * toPopupUnits;
        anchor.top = anchorRect.y * toPopupUnits;
        anchor.right = (anchorRect.x + anchorRect.width) * toPopupUnits;
        anchor.bottom = (anchorRect.y + anchorRect.height) * toPopupUnits;
        return true;
    }

    private moveTo(offset: UiOffset, position: Readonly<UiPopupPosition>): boolean {
        if (offset.x === position.x && offset.y === position.y && offset.anchorX === OFFSET_ANCHOR && offset.anchorY === OFFSET_ANCHOR) return false;
        offset.x = position.x;
        offset.y = position.y;
        offset.anchorX = OFFSET_ANCHOR;
        offset.anchorY = OFFSET_ANCHOR;
        return true;
    }
}

export const UI_POPUP_MENU_SYSTEMS: readonly SystemCtor<System>[] = [UiPopupChainSystem, UiPopupSidePlacementSystem];
