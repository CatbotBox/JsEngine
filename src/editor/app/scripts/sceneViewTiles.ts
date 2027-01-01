import {commandBufferOf} from "@jsengine/engine/core";
import type {Component, Entity, System, SystemCtor} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiEvents, UiImage, UiInteractable, UiTooltip} from "@jsengine/engine/ui";
import type {EditorPaletteTile} from "../../editorProtocol";
import {paintProblem} from "../../model/tilePaint";
import type {TilePaint} from "../../model/tilePaint";
import {EditorAppSceneView, EditorAppTileList, EditorAppTileName, EditorAppTilePalette} from "./components";
import {columnLayout, fixedSize, rowLayout, showText, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {thumbnailBoxOf, thumbnailSpriteOf} from "./projectItemLook";
import {EditorAppSceneInputSystem} from "./sceneViewInput";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";
import {UiTreeBuilder} from "./uiTreeBuilder";
import {destroyUiTrees} from "./uiTrees";

const NAME_PREFIX = "sceneViewTiles";
const TILES_PER_ROW = 6;
const TILE_WIDTH = 6;
const TILE_HEIGHT = 3;
const PICTURE_BOX = {width: 4, height: 2};
const NO_GAP = 0;
const NOT_CHOSEN = TextColor.DEFAULT;

interface ShownTile {
    readonly button: Entity;
    readonly letter: string;
}

interface ShownTiles {
    readonly tiles: readonly EditorPaletteTile[];
    readonly root: Entity;
    readonly buttons: readonly ShownTile[];
}

function pictureParts({letter, picture}: EditorPaletteTile): Component[] {
    if (picture === undefined) return [textOf(letter)];
    const {width, height} = thumbnailBoxOf(picture, PICTURE_BOX);
    return [Object.assign(new UiImage(), {image: thumbnailSpriteOf(picture), fit: "stretch"}), fixedSize(width, height)];
}

function buttonParts({name, letter}: EditorPaletteTile): Component[] {
    return [new UiBox(), new UiInteractable(), rowLayout(NO_GAP, "center"), fixedSize(TILE_WIDTH, TILE_HEIGHT), Object.assign(new UiTooltip(), {text: name === "" ? letter : name})];
}

export class EditorAppTilePaletteSystem extends EditorAppSystem {
    private readonly _palettes = this.createEntityQuery([EditorAppTilePalette]);
    private readonly _lists = this.createEntityQuery([EditorAppTileList]);
    private readonly _names = this.createEntityQuery([EditorAppTileName]);
    private readonly _shown = new Map<Entity, ShownTiles>();

    override updateBefore(): readonly SystemCtor<System>[] {
        return [EditorAppSceneInputSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate([EditorAppSceneView]);
    }

    onUpdate(): void {
        const workspace = this.world.resources.getOrCreate(EditorAppProject).workspace, isPainting = workspace?.tool === "paint" && paintProblem(workspace) === undefined;
        for (const palette of entitiesIncludingDisabled(this._palettes)) showIf(this.world, palette, isPainting);
        if (workspace === undefined || !isPainting) return;
        const {tilePaint} = workspace, lists = entitiesIncludingDisabled(this._lists);
        for (const list of this._shown.keys()) if (!lists.includes(list)) this._shown.delete(list);
        for (const list of lists) this.showTiles(list, tilePaint);
        for (const name of entitiesIncludingDisabled(this._names)) showText(this.world, name, tilePaint.tileName);
    }

    private showTiles(list: Entity, paint: TilePaint): void {
        let shown = this._shown.get(list);
        if (shown?.tiles !== paint.tiles) this._shown.set(list, shown = this.build(list, paint.tiles, shown));
        const events = this.world.resources.tryGet(UiEvents), chosenBackground = editorAppLookOf(this.world).toolbarChecked;
        for (const {button, letter} of shown.buttons) if (events?.clicked(button) === true) paint.choose(letter);
        for (const {button, letter} of shown.buttons) {
            const box = this.entityManager.getComponent<UiBox>(button, UiBox), background = letter === paint.letter && paint.mode !== "eraser" ? chosenBackground : NOT_CHOSEN;
            if (box !== undefined && box.background !== background) box.background = background;
        }
    }

    private build(list: Entity, tiles: readonly EditorPaletteTile[], before: ShownTiles | undefined): ShownTiles {
        if (before !== undefined) destroyUiTrees(this.world, commandBufferOf(this.world), [before.root]);
        const tree = new UiTreeBuilder(this.world, NAME_PREFIX), root = tree.add(list, "rows", [columnLayout(NO_GAP)]), buttons: ShownTile[] = [];
        for (let first = 0; first < tiles.length; first += TILES_PER_ROW) {
            const row = tree.add(root, `row${first}`, [rowLayout(NO_GAP)]);
            for (const tile of tiles.slice(first, first + TILES_PER_ROW)) {
                const button = tree.add(row, `[${tile.letter}]`, buttonParts(tile));
                tree.add(button, `[${tile.letter}].picture`, pictureParts(tile));
                buttons.push({button, letter: tile.letter});
            }
        }
        tree.finish();
        return {tiles, root, buttons};
    }
}
