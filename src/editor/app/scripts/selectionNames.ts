import {commandBufferOf, Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {Parent, TranslationSystemGroup} from "@jsengine/engine/translation";
import {UI_HIT_TEST_MODES, UiBox, UiHitTest, UiLayout, UiOffset, UiText} from "@jsengine/engine/ui";
import {NAME_PADDING_COLUMNS, othersSelectionNamesOf} from "../../model/othersSelectionNames";
import type {SelectionName} from "../../model/othersSelectionNames";
import {COLLABORATOR_TEXT} from "./collaboratorColors";
import {EditorAppSceneView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppSelectionName} from "./sceneTabsComponents";
import {EditorAppSceneInputSystem} from "./sceneViewInput";
import {EditorAppSceneViewSystem} from "./sceneViewPanel";

const LABEL_NAME = "selectionName";
const LABEL_COMPONENTS = {write: {text: UiText, box: UiBox, offset: UiOffset}};
const WITH_ENTITY = {includeEntity: true as const};
const NO_TEXT = "";
const VIEW_START = 0;

export class EditorAppSelectionNamesSystem extends EditorAppSystem {
    private readonly _views = this.createEntityQuery([EditorAppSceneView]);
    private readonly _labels = this.createEntityQuery([EditorAppSelectionName, UiText, UiBox, UiOffset]);
    private readonly _labelsOfViews = new Map<Entity, Entity[]>();
    private readonly _names = new Map<Entity, SelectionName>();

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppSceneViewSystem, EditorAppSceneInputSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject), others = project.workspace?.othersSelections.all ?? [];
        this._names.clear();
        for (const view of this._labelsOfViews.keys()) if (!this.world.entityManager.exists(view)) this._labelsOfViews.delete(view);
        for (const {entity, controller, rootScale} of project.sceneViews.all) {
            othersSelectionNamesOf(controller.overlay(), others, rootScale).forEach((name, index) => this._names.set(this.labelOf(entity, index), name));
        }
        this._labels.stream(LABEL_COMPONENTS, WITH_ENTITY).consume(({entity, text, box, offset}) => {
            const name = this._names.get(entity);
            const shownText = name?.text ?? NO_TEXT, background = name === undefined ? TextColor.DEFAULT : TextColor.packedRgb(name.color);
            const x = name?.x ?? VIEW_START, y = name?.y ?? VIEW_START;
            if (text.text === shownText && box.background === background && offset.x === x && offset.y === y) return Unchanged;
            text.text = shownText;
            box.background = background;
            offset.x = x;
            offset.y = y;
            return undefined;
        });
    }

    private labelOf(view: Entity, index: number): Entity {
        let labels = this._labelsOfViews.get(view);
        if (labels === undefined) this._labelsOfViews.set(view, labels = []);
        return labels[index] ??= this.createLabel(view);
    }

    private createLabel(view: Entity): Entity {
        return commandBufferOf(this.world).createEntity(LABEL_NAME, [
            new Parent(view),
            new EditorAppSelectionName(),
            Object.assign(new UiText(), {foreground: COLLABORATOR_TEXT}),
            new UiBox(),
            Object.assign(new UiLayout(), {paddingLeft: NAME_PADDING_COLUMNS, paddingRight: NAME_PADDING_COLUMNS}),
            new UiOffset(),
            Object.assign(new UiHitTest(), {mode: UI_HIT_TEST_MODES.never}),
        ]);
    }
}
