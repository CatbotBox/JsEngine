import {ComponentType, System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {Camera} from "../../rendering/camera";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {ScreenSize} from "../../rendering/screenSize";
import {untrackedComponentOf} from "../../scene/sceneHierarchy";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import {UiOffset} from "../node/uiOffset";
import {UI_POPUP_PLACEMENTS, UI_POPUP_SORT_ORDER, UiPopup} from "./uiPopup";
import {isClippedAway, placePopup, UiPopupAnchorBox, UiPopupPosition} from "./uiPopupPlacement";
import {UiRect} from "../node/uiRect";
import {UiSize} from "../node/uiSize";
import {UiSortOrder} from "../node/uiSortOrder";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiSplitLayoutGroup} from "../dock/uiSplitLayoutGroup";
import type {SystemCtor} from "../../core/system";

const OFFSET_ANCHOR = 0;

export class UiPopupPlacementSystem extends System {
    private readonly _popups = this.createEntityQuery([UiPopup, UiRect, UiOffset, UiSize, UiSortOrder]);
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
        return [UiLayoutSystem, UiSplitLayoutGroup];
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
        let placed = false;
        this._popups.stream({read: {popup: UiPopup, rect: UiRect}, write: {offset: UiOffset, size: UiSize, sortOrder: UiSortOrder}}, {includeEntity: true})
            .consume(({entity, popup, rect, offset, size, sortOrder}) => {
                let changed = false;
                if (sortOrder.order < UI_POPUP_SORT_ORDER) {
                    sortOrder.order = UI_POPUP_SORT_ORDER;
                    changed = true;
                }
                if (this.place(entity, popup, rect, offset, size)) changed = true;
                if (!changed) return Unchanged;
                placed = true;
                return undefined;
            });
        if (placed) this._layout.update();
    }

    private place(entity: Entity, popup: Readonly<UiPopup>, rect: Readonly<UiRect>, offset: UiOffset, size: UiSize): boolean {
        if (popup.placement !== UI_POPUP_PLACEMENTS.below && popup.placement !== UI_POPUP_PLACEMENTS.above) return false;
        const tree = this._tree;
        const popupNode = tree.indexOf(entity), anchorNode = tree.indexOf(popup.anchor);
        if (popupNode === NOT_IN_TREE || anchorNode === NOT_IN_TREE) return false;
        const anchorRect = untrackedComponentOf<UiRect>(this.world, popup.anchor, ComponentType.of(UiRect))!;
        if (isClippedAway(anchorRect)) return false;
        const popupScale = tree.rootScaleOf(popupNode);
        const toPopupUnits = tree.rootScaleOf(anchorNode) / popupScale;
        const anchor = this._anchor;
        anchor.left = anchorRect.x * toPopupUnits;
        anchor.top = anchorRect.y * toPopupUnits;
        anchor.right = (anchorRect.x + anchorRect.width) * toPopupUnits;
        anchor.bottom = (anchorRect.y + anchorRect.height) * toPopupUnits;
        let changed = false;
        const anchorWidth = anchor.right - anchor.left;
        if (popup.matchAnchorWidth && size.minWidth !== anchorWidth) {
            size.minWidth = anchorWidth;
            changed = true;
        }
        const width = popup.matchAnchorWidth ? Math.max(rect.width, anchorWidth) : rect.width;
        const position = placePopup(popup.placement, anchor, width, rect.height, this._screenWidth / popupScale, this._screenHeight / popupScale, this._position);
        if (offset.x === position.x && offset.y === position.y && offset.anchorX === OFFSET_ANCHOR && offset.anchorY === OFFSET_ANCHOR) return changed;
        offset.x = position.x;
        offset.y = position.y;
        offset.anchorX = OFFSET_ANCHOR;
        offset.anchorY = OFFSET_ANCHOR;
        return true;
    }
}
