import {commandBufferOf, NULL_ENTITY, Resource, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiEvents, UiText, UiTextField} from "@jsengine/engine/ui";
import type {UiTextWrap} from "@jsengine/engine/ui";
import {CHAT_EMPTY_TEXT, CHAT_HEADING, CHAT_MAX_LENGTH, CHAT_PLACEHOLDER, chatAvailable, chatLines, chatLineText, titleWithUnread} from "../../model/collabChat";
import {badgedCollaboratorText, COLLABORATORS_HEADING, collaboratorLines} from "../../model/collaborators";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {NO_MULTIPLAYER_TEXT} from "../../model/networkSessionLines";
import type {NetworkSessionLine} from "../../model/networkSessionLines";
import {NetworkSessionsWatch} from "../../model/networkSessionsWatch";
import type {WorkspaceCollaboration} from "../../model/workspaceCollaboration";
import type {CollabChatMessage, CollabMember} from "../../project/collabProtocol";
import type {DockPanelKind} from "../../project/dockPanelIds";
import {DOCK_PANEL_TITLES} from "../../project/dockPanelTitles";
import {EditorAppPanel} from "./components";
import {fillWidth, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {markedWidgetOf, widgetOf} from "./inspectorDrawer";
import {EditorAppNetworkChatInput, EditorAppNetworkEmpty, EditorAppNetworkSessionLine, EditorAppNetworkSessions} from "./networkComponents";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";
import {showPadding} from "./systemsLayout";
import {systemsLookOf} from "./systemsLook";
import {shownInUi} from "./shownInUi";
import {destroyUiTrees} from "./uiTrees";
import {UiTreeBuilder} from "./uiTreeBuilder";

export interface ShownNetworkLine {
    readonly text: string;
    readonly foreground: TextColor;
}

const NO_SESSION_LINES: readonly NetworkSessionLine[] = [];
const NO_MEMBERS: readonly CollabMember[] = [];
const NO_CHAT: readonly CollabChatMessage[] = [];
const NO_LINES: readonly ShownNetworkLine[] = [];
const NO_ENTITIES: readonly Entity[] = [];
const WORD_WRAP: UiTextWrap = "word";
const INCLUDE_DISABLED = true;
const EMPTY_COMPONENTS = {write: {text: UiText}};
const CHAT_INPUTS = {write: {field: UiTextField}};
const ALSO_DISABLED = {includeDisabled: INCLUDE_DISABLED};
const WITH_ENTITIES_ALSO_DISABLED = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const NETWORK_PANEL: DockPanelKind = "network";
const NO_TEXT = "";
const NONE_UNREAD = 0;

export class EditorAppNetworkPanel extends Resource {
    public watch: NetworkSessionsWatch | undefined = undefined;
    public workspace: EditorWorkspace | undefined = undefined;
    public shownSessionLines: readonly NetworkSessionLine[] = NO_SESSION_LINES;
    public shownMembers: readonly CollabMember[] = NO_MEMBERS;
    public shownChat: readonly CollabChatMessage[] = NO_CHAT;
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

function lineColor(look: EditorAppLook, line: NetworkSessionLine): TextColor {
    return line.connected ? look.text : look.note;
}

function chatShownLines(look: EditorAppLook, collaborationOrNone: WorkspaceCollaboration | undefined): readonly ShownNetworkLine[] {
    if (!chatAvailable(collaborationOrNone)) return NO_LINES;
    const lines = chatLines(collaborationOrNone);
    const messages = lines.length === 0 ? [{text: CHAT_EMPTY_TEXT, foreground: look.note}] : lines.map(line => ({text: chatLineText(line), foreground: TextColor.packedRgb(line.color)}));
    return [{text: CHAT_HEADING, foreground: look.note}, ...messages];
}

export function shownNetworkLines(look: EditorAppLook, workspace: EditorWorkspace | undefined, sessionLines: readonly NetworkSessionLine[]): readonly ShownNetworkLine[] {
    const collaborators = collaboratorLines(workspace?.collaboration);
    const heading: readonly ShownNetworkLine[] = collaborators.length === 0 ? NO_LINES : [{text: COLLABORATORS_HEADING, foreground: look.note}];
    return [
        ...heading,
        ...collaborators.map(line => ({text: badgedCollaboratorText(line), foreground: TextColor.packedRgb(line.color)})),
        ...chatShownLines(look, workspace?.collaboration),
        ...sessionLines.map(line => ({text: line.text, foreground: lineColor(look, line)})),
    ];
}

export class EditorAppNetworkSystem extends System {
    private readonly _empties = this.createEntityQuery([EditorAppNetworkEmpty, UiText]);
    private readonly _lists = this.createEntityQuery([EditorAppNetworkSessions]);
    private readonly _chatInputs = this.createEntityQuery([EditorAppNetworkChatInput, UiTextField]);
    private readonly _panels = this.createEntityQuery([EditorAppPanel]);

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
        const collaboration = workspace?.collaboration;
        const empties = entitiesIncludingDisabled(this._empties), lists = entitiesIncludingDisabled(this._lists);
        const visible = [...empties, ...lists].some(entity => shownInUi(this.world, entity));
        if (visible !== panel.visible) {
            panel.visible = visible;
            panel.watch?.setVisible(visible);
        }
        if (visible) collaboration?.markChatRead();
        this.sendTypedChat(collaboration);
        const sessionLines = panel.watch?.lines ?? NO_SESSION_LINES;
        const members = collaboration?.members ?? NO_MEMBERS;
        const chat = collaboration?.chat ?? NO_CHAT;
        if (sessionLines !== panel.shownSessionLines || members !== panel.shownMembers || chat !== panel.shownChat) {
            panel.shownSessionLines = sessionLines;
            panel.shownMembers = members;
            panel.shownChat = chat;
            this.showLines(panel, lists[0] ?? NULL_ENTITY, shownNetworkLines(editorAppLookOf(this.world), workspace, sessionLines));
        }
        const listed = panel.watch?.running === true || members.length > 0;
        this._empties.stream(EMPTY_COMPONENTS, ALSO_DISABLED).consume(({text}) => {
            if (text.text === NO_MULTIPLAYER_TEXT) return Unchanged;
            text.text = NO_MULTIPLAYER_TEXT;
            return undefined;
        });
        const look = systemsLookOf(this.world);
        for (const empty of empties) {
            showIf(this.world, empty, !listed);
            showPadding(this.world, empty, look.placeholderPaddingX, look.placeholderPaddingY);
        }
        for (const list of lists) showIf(this.world, list, listed);
        this.showChatInput(chatAvailable(collaboration));
        this.showTitle(collaboration?.unreadChat ?? NONE_UNREAD);
    }

    private sendTypedChat(collaborationOrNone: WorkspaceCollaboration | undefined): void {
        const events = this.world.resources.tryGet(UiEvents);
        if (events === undefined || collaborationOrNone === undefined) return;
        for (const submit of events.of("submit")) {
            const field = markedWidgetOf(this.world, submit.target, EditorAppNetworkChatInput, UiTextField);
            if (field !== undefined && collaborationOrNone.sendChat(field.text)) field.text = NO_TEXT;
        }
    }

    private showChatInput(available: boolean): void {
        this._chatInputs.stream(CHAT_INPUTS, WITH_ENTITIES_ALSO_DISABLED).consume(({entity, field}) => {
            showIf(this.world, entity, available);
            if (field.placeholder === CHAT_PLACEHOLDER && field.maxLength === CHAT_MAX_LENGTH) return Unchanged;
            field.placeholder = CHAT_PLACEHOLDER;
            field.maxLength = CHAT_MAX_LENGTH;
            return undefined;
        });
    }

    private showTitle(unread: number): void {
        const title = titleWithUnread(DOCK_PANEL_TITLES.network, unread);
        for (const entity of entitiesIncludingDisabled(this._panels)) {
            const shown = widgetOf(this.world, entity, EditorAppPanel);
            if (shown !== undefined && shown.panel === NETWORK_PANEL && shown.title !== title) shown.title = title;
        }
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
