import {NETWORK_CONNECTED_HOOK, NETWORK_SESSION_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {CHAT_EMPTY_TEXT, CHAT_HEADING, CHAT_MAX_LENGTH, CHAT_PLACEHOLDER, chatAvailable, chatLines} from "../model/collabChat";
import {COLLABORATORS_HEADING, collaboratorLines, cssColorOf} from "../model/collaborators";
import {NO_MULTIPLAYER_TEXT} from "../model/networkSessionLines";
import {NetworkSessionsWatch} from "../model/networkSessionsWatch";

const ENTER_KEY = "Enter";
const TEXT_INPUT_TYPE = "text";

export class NetworkSessionsView {
    private readonly collaborators: HTMLElement;
    private readonly chat: HTMLElement;
    private readonly chatMessages: HTMLElement;
    private readonly chatInput: HTMLInputElement;
    private readonly empty: HTMLElement;
    private readonly list: HTMLElement;
    private readonly watch: NetworkSessionsWatch;
    private visible = false;

    public constructor(private readonly element: HTMLElement, private readonly workspace: EditorWorkspace) {
        const document = element.ownerDocument;
        this.collaborators = createElement(document, "div", "collaborators");
        this.chat = createElement(document, "div", "chat");
        this.chatMessages = createElement(document, "div", "chat-messages");
        this.chatInput = createElement(document, "input", "field-input chat-input");
        this.chatInput.type = TEXT_INPUT_TYPE;
        this.chatInput.maxLength = CHAT_MAX_LENGTH;
        this.chatInput.placeholder = CHAT_PLACEHOLDER;
        this.chatInput.setAttribute("aria-label", CHAT_HEADING);
        this.chatInput.addEventListener("keydown", event => {
            if (event.key !== ENTER_KEY) return;
            event.preventDefault();
            if (workspace.collaboration?.sendChat(this.chatInput.value) === true) this.chatInput.value = "";
        });
        this.chat.append(createElement(document, "h3", "chat-heading", CHAT_HEADING), this.chatMessages, this.chatInput);
        this.empty = createElement(document, "p", "panel-placeholder", NO_MULTIPLAYER_TEXT);
        this.list = createElement(document, "div", "network-sessions");
        element.replaceChildren(this.collaborators, this.chat, this.empty, this.list);
        this.watch = new NetworkSessionsWatch(workspace);
        this.watch.onChange(() => this.render());
        workspace.on("collaborators", () => {
            this.renderCollaborators();
            this.renderChat();
        });
        workspace.on("chat", () => this.renderChat());
        this.render();
        this.renderCollaborators();
        this.renderChat();
    }

    public setVisible(visible: boolean): void {
        this.visible = visible;
        this.watch.setVisible(visible);
        if (visible) this.workspace.collaboration?.markChatRead();
    }

    private render(): void {
        const running = this.watch.running;
        this.empty.hidden = running;
        this.list.hidden = !running;
        const document = this.element.ownerDocument;
        this.list.replaceChildren(...this.watch.lines.map(line => {
            const row = createElement(document, "p", "network-session", line.text);
            row.setAttribute(NETWORK_SESSION_HOOK, line.role);
            row.setAttribute(NETWORK_CONNECTED_HOOK, String(line.connected));
            return row;
        }));
    }

    private renderCollaborators(): void {
        const lines = collaboratorLines(this.workspace.collaboration);
        this.collaborators.hidden = lines.length === 0;
        const document = this.element.ownerDocument;
        this.collaborators.replaceChildren(createElement(document, "h3", "collaborators-heading", COLLABORATORS_HEADING), ...lines.map(line => {
            const row = createElement(document, "p", "collaborator");
            const swatch = createElement(document, "span", "collaborator-swatch");
            swatch.style.background = cssColorOf(line.color);
            row.append(swatch, createElement(document, "span", "collaborator-name", line.text));
            if (line.badgeOrNone !== undefined) row.append(createElement(document, "span", "collaborator-badge", line.badgeOrNone));
            return row;
        }));
    }

    private renderChat(): void {
        const collaboration = this.workspace.collaboration;
        this.chat.hidden = !chatAvailable(collaboration);
        if (this.visible) collaboration?.markChatRead();
        const document = this.element.ownerDocument;
        const lines = chatLines(collaboration);
        if (lines.length === 0) {
            this.chatMessages.replaceChildren(createElement(document, "p", "chat-empty", CHAT_EMPTY_TEXT));
            return;
        }
        this.chatMessages.replaceChildren(...lines.map(line => {
            const row = createElement(document, "p", "chat-message");
            const name = createElement(document, "span", "chat-name", `${line.name}:`);
            name.style.color = cssColorOf(line.color);
            row.append(createElement(document, "span", "chat-time", line.time), name, createElement(document, "span", "chat-text", line.text));
            return row;
        }));
        this.chatMessages.scrollTop = this.chatMessages.scrollHeight;
    }
}
