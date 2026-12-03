import {commandBufferOf, NULL_ENTITY, Resource, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiText} from "@jsengine/engine/ui";
import type {UiTextWrap} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {NO_MULTIPLAYER_TEXT} from "../../model/networkSessionLines";
import type {NetworkSessionLine} from "../../model/networkSessionLines";
import {NetworkSessionsWatch} from "../../model/networkSessionsWatch";
import {fillWidth, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppNetworkEmpty, EditorAppNetworkSessionLine, EditorAppNetworkSessions} from "./networkComponents";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";
import {showPadding} from "./systemsLayout";
import {systemsLookOf} from "./systemsLook";
import {shownInUi} from "./shownInUi";
import {destroyUiTrees} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

export const SINGLE_PLAYER_APP_TEXT = "The editor app plays single-player for now: multiplayer Play, with a line of network stats per session here, runs in the editor page (jsengine edit).";

const NO_LINES: readonly NetworkSessionLine[] = [];
const NO_ENTITIES: readonly Entity[] = [];
const WORD_WRAP: UiTextWrap = "word";
const INCLUDE_DISABLED = true;
const EMPTY_COMPONENTS = {write: {text: UiText}};
const ALSO_DISABLED = {includeDisabled: INCLUDE_DISABLED};

export class EditorAppNetworkPanel extends Resource {
    public watch: NetworkSessionsWatch | undefined = undefined;
    public workspace: EditorWorkspace | undefined = undefined;
    public shownLines: readonly NetworkSessionLine[] = NO_LINES;
    public lineEntities: readonly Entity[] = NO_ENTITIES;
    public visible = false;

    public follow(workspace: EditorWorkspace | undefined): void {
        this.watch?.dispose();
        this.workspace = workspace;
        this.watch = workspace === undefined ? undefined : new NetworkSessionsWatch(workspace);
        this.visible = false;
    }

    public dispose(): void {
        this.follow(undefined);
    }
}

export function networkEmptyText(workspace: EditorWorkspace | undefined): string {
    return workspace?.session.playSessions === undefined ? SINGLE_PLAYER_APP_TEXT : NO_MULTIPLAYER_TEXT;
}

function lineColor(look: EditorAppLook, line: NetworkSessionLine): TextColor {
    return line.connected ? look.text : look.note;
}

export class EditorAppNetworkSystem extends System {
    private readonly _empties = this.createEntityQuery([EditorAppNetworkEmpty, UiText]);
    private readonly _lists = this.createEntityQuery([EditorAppNetworkSessions]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._empties);
        this.requireAnyForUpdate(this._lists);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(EditorAppNetworkPanel)?.dispose();
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const panel = resources.getOrCreate(EditorAppNetworkPanel);
        const workspace = resources.getOrCreate(EditorAppProject).workspace;
        if (workspace !== panel.workspace) panel.follow(workspace);
        const empties = entitiesIncludingDisabled(this._empties), lists = entitiesIncludingDisabled(this._lists);
        const visible = [...empties, ...lists].some(entity => shownInUi(this.world, entity));
        if (visible !== panel.visible) {
            panel.visible = visible;
            panel.watch?.setVisible(visible);
        }
        const running = panel.watch?.running === true;
        const emptyText = networkEmptyText(workspace);
        this._empties.stream(EMPTY_COMPONENTS, ALSO_DISABLED).consume(({text}) => {
            if (text.text === emptyText) return Unchanged;
            text.text = emptyText;
            return undefined;
        });
        const look = systemsLookOf(this.world);
        for (const empty of empties) {
            showIf(this.world, empty, !running);
            showPadding(this.world, empty, look.placeholderPaddingX, look.placeholderPaddingY);
        }
        for (const list of lists) showIf(this.world, list, running);
        const lines = panel.watch?.lines ?? NO_LINES;
        if (lines === panel.shownLines) return;
        if (lines.length === panel.lineEntities.length) this.updateLines(panel, lines);
        else this.rebuildLines(panel, lists[0] ?? NULL_ENTITY, lines);
    }

    private updateLines(panel: EditorAppNetworkPanel, lines: readonly NetworkSessionLine[]): void {
        const look = editorAppLookOf(this.world), entityManager = this.entityManager;
        panel.shownLines = lines;
        panel.lineEntities.forEach((entity, index) => {
            const text = entityManager.exists(entity) ? entityManager.getComponent<UiText>(entity, UiText) : undefined;
            const line = lines[index], foreground = lineColor(look, line);
            if (text === undefined || (text.text === line.text && text.foreground === foreground)) return;
            text.text = line.text;
            text.foreground = foreground;
        });
    }

    private rebuildLines(panel: EditorAppNetworkPanel, list: Entity, lines: readonly NetworkSessionLine[]): void {
        destroyUiTrees(this.world, commandBufferOf(this.world), panel.lineEntities);
        panel.shownLines = lines;
        panel.lineEntities = NO_ENTITIES;
        if (list === NULL_ENTITY) return;
        const look = editorAppLookOf(this.world);
        const tree = new UiTreeBuilder(this.world, "network");
        panel.lineEntities = lines.map((line, index) => tree.add(list, `session${index}`, [
            Object.assign(textOf(line.text, lineColor(look, line)), {wrap: WORD_WRAP}), fillWidth(), new EditorAppNetworkSessionLine(),
        ]));
        tree.finishReplacingChildrenOf(list);
    }
}
