import {ComponentType, System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {Camera} from "../../rendering/camera";
import {NO_COVERED_SCREEN_EDGES} from "../../rendering/coveredScreenEdges";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {coveredScreenEdgesOf} from "../../rendering/screenSafeArea";
import {ScreenSize} from "../../rendering/screenSize";
import {untrackedComponentOf} from "../../scene/sceneHierarchy";
import {borderInsetOf} from "../layout/flexStyle";
import {UiBox} from "../node/uiBox";
import {UiLayout} from "../node/uiLayout";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiOffset} from "../node/uiOffset";
import {UI_POPUP_SIDE_PLACEMENTS, UiPopup} from "./uiPopup";
import {boxPopupAnchor, boxSafeArea, edgesCoveringPopup, movePopupTo, placePopupAtPoint, placePopupRightOf, UiPopupAnchorBox, UiPopupPosition} from "./uiPopupPlacement";
import {UiRect} from "../node/uiRect";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiPopupChainSystem} from "./uiPopupChain";
import {UiPopupPlacementSystem} from "./uiPopupPlacementSystem";
import type {SystemCtor} from "../../core/system";

const NO_PADDING = 0;

export class UiPopupSidePlacementSystem extends System {
    private readonly _popups = this.createEntityQuery([UiPopup, UiRect, UiOffset]);
    private readonly _cameras = this.createEntityQuery([Camera, ScreenSize]);
    private readonly _anchor = new UiPopupAnchorBox();
    private readonly _safeArea = new UiPopupAnchorBox();
    private readonly _position = new UiPopupPosition();
    private _layout!: UiLayoutSystem;
    private _tree!: UiTreeIndex;
    private _covered = NO_COVERED_SCREEN_EDGES;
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
        this._covered = coveredScreenEdgesOf(this.world);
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
        const safeArea = boxSafeArea(this._safeArea, edgesCoveringPopup(tree, popupNode, this._covered), this._screenWidth / popupScale, this._screenHeight / popupScale);
        if (atPoint) return movePopupTo(offset, placePopupAtPoint(popup.pointX, popup.pointY, rect.width, rect.height, safeArea, this._position), safeArea);
        if (!this.boxAnchor(popup.anchor, popupScale)) return false;
        const contentTop = this.contentTopInsetOf(entity);
        this._anchor.top -= contentTop;
        this._anchor.bottom -= contentTop;
        return movePopupTo(offset, placePopupRightOf(this._anchor, rect.width, rect.height, safeArea, this._position), safeArea);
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
        boxPopupAnchor(this._anchor, anchorRect, tree.scaleOf(anchorNode) / popupScale);
        return true;
    }
}

export const UI_POPUP_MENU_SYSTEMS: readonly SystemCtor<System>[] = [UiPopupChainSystem, UiPopupSidePlacementSystem];
