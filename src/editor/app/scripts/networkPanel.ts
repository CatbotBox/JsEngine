import {commandBufferOf, NULL_ENTITY, Resource, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiText} from "@jsengine/engine/ui";
import type {UiTextWrap} from "@jsengine/engine/ui";
import {COLLABORATORS_HEADING, collaboratorLines} from "../../model/collaborators";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {NO_MULTIPLAYER_TEXT} from "../../model/networkSessionLines";
import type {NetworkSessionLine} from "../../model/networkSessionLines";
import {NetworkSessionsWatch} from "../../model/networkSessionsWatch";
import type {CollabMember} from "../../project/collabProtocol";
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

export interface ShownNetworkLine {
    readonly text: string;
    readonly foreground: TextColor;
}

const NO_SESSION_LINES: readonly NetworkSessionLine[] = [];
const NO_MEMBERS: readonly CollabMember[] = [];
const NO_LINES: readonly ShownNetworkLine[] = [];
const NO_ENTITIES: readonly Entity[] = [];
const WORD_WRAP: UiTextWrap = "word";
const INCLUDE_DISABLED = true;
const EMPTY_COMPONENTS = {write: {text: UiText}};
const ALSO_DISABLED = {includeDisabled: INCLUDE_DISABLED};

export class EditorAppNetworkPanel extends Resource {
    public watch: NetworkSessionsWatch | undefined = undefined;
    public workspace: EditorWorkspace | undefined = undefined;
    public shownSessionLines: readonly NetworkSessionLine[] = NO_SESSION_LINES;
    public shownMembers: readonly CollabMember[] = NO_MEMBERS;
    public shownLines: readonly ShownNetworkLine[] = NO_LINES;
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

export function shownNetworkLines(look: EditorAppLook, workspace: EditorWorkspace | undefined, sessionLines: readonly NetworkSessionLine[]): readonly ShownNetworkLine[] {
    const collaborators = collaboratorLines(workspace?.collaboration);
    const heading: readonly ShownNetworkLine[] = collaborators.length === 0 ? NO_LINES : [{text: COLLABORATORS_HEADING, foreground: look.note}];
    return [
        ...heading,
        ...collaborators.map(line => ({text: line.text, foreground: TextColor.packedRgb(line.color)})),
        ...sessionLines.map(line => ({text: line.text, foreground: lineColor(look, line)})),
    ];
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
        const sessionLines = panel.watch?.lines ?? NO_SESSION_LINES;
        const members = workspace?.collaboration?.members ?? NO_MEMBERS;
        if (sessionLines !== panel.shownSessionLines || members !== panel.shownMembers) {
            panel.shownSessionLines = sessionLines;
            panel.shownMembers = members;
            this.showLines(panel, lists[0] ?? NULL_ENTITY, shownNetworkLines(editorAppLookOf(this.world), workspace, sessionLines));
        }
        const listed = panel.watch?.running === true || members.length > 0;
        const emptyText = networkEmptyText(workspace);
        this._empties.stream(EMPTY_COMPONENTS, ALSO_DISABLED).consume(({text}) => {
            if (text.text === emptyText) return Unchanged;
            text.text = emptyText;
            return undefined;
        });
        const look = systemsLookOf(this.world);
        for (const empty of empties) {
            showIf(this.world, empty, !listed);
            showPadding(this.world, empty, look.placeholderPaddingX, look.placeholderPaddingY);
        }
        for (const list of lists) showIf(this.world, list, listed);
    }

    private showLines(panel: EditorAppNetworkPanel, list: Entity, lines: readonly ShownNetworkLine[]): void {
        if (lines.length === panel.lineEntities.length) this.updateLines(panel, lines);
        else this.rebuildLines(panel, list, lines);
    }

    private updateLines(panel: EditorAppNetworkPanel, lines: readonly ShownNetworkLine[]): void {
        const entityManager = this.entityManager;
        panel.shownLines = lines;
        panel.lineEntities.forEach((entity, index) => {
            const text = entityManager.exists(entity) ? entityManager.getComponent<UiText>(entity, UiText) : undefined;
            const line = lines[index];
            if (text === undefined || (text.text === line.text && text.foreground === line.foreground)) return;
            text.text = line.text;
            text.foreground = line.foreground;
        });
    }

    private rebuildLines(panel: EditorAppNetworkPanel, list: Entity, lines: readonly ShownNetworkLine[]): void {
        destroyUiTrees(this.world, commandBufferOf(this.world), panel.lineEntities);
        panel.shownLines = lines;
        panel.lineEntities = NO_ENTITIES;
        if (list === NULL_ENTITY) return;
        const tree = new UiTreeBuilder(this.world, "network");
        panel.lineEntities = lines.map((line, index) => tree.add(list, `session${index}`, [
            Object.assign(textOf(line.text, line.foreground), {wrap: WORD_WRAP}), fillWidth(), new EditorAppNetworkSessionLine(),
        ]));
        tree.finishReplacingChildrenOf(list);
    }
}
