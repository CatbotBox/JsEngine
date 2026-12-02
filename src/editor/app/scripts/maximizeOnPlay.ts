import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {activatePanel, stackOfPanel} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import {isLayoutMaximized} from "../../model/gameViewOptions";
import {GAME_VIEW_ID} from "../../project/dockPanelIds";
import type {DockPanelId} from "../../project/dockPanelIds";
import {EditorAppProject} from "./editorAppProject";
import {NO_MAXIMIZED_STACK} from "./editorAppUi";

const NOT_MAXIMIZED_BY_PLAY = false;

export class EditorAppMaximizeOnPlaySystem extends System {
    private _maximizedByPlay = NOT_MAXIMIZED_BY_PLAY;
    private _restored = NO_MAXIMIZED_STACK;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject);
        const workspace = project.workspace;
        const wanted = workspace !== undefined && isLayoutMaximized(workspace.gameViewOptions, project.play.mode);
        if (wanted === this._maximizedByPlay) return;
        const dock = project.ui.dock();
        if (dock === undefined) return;
        const layout = dock.layout as DockLayout<DockPanelId>;
        const gameStack = stackOfPanel(layout, GAME_VIEW_ID);
        this._maximizedByPlay = wanted;
        if (wanted) {
            if (gameStack === undefined) return;
            this._restored = dock.maximized;
            dock.layout = activatePanel(layout, GAME_VIEW_ID);
            project.ui.maximizeStack(gameStack.id);
            return;
        }
        if (gameStack !== undefined && dock.maximized === gameStack.id) project.ui.maximizeStack(this._restored);
        this._restored = NO_MAXIMIZED_STACK;
    }
}
