import {NETWORK_CONNECTED_HOOK, NETWORK_SESSION_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {COLLABORATORS_HEADING, collaboratorLines, cssColorOf} from "../model/collaborators";
import {NO_MULTIPLAYER_TEXT} from "../model/networkSessionLines";
import {NetworkSessionsWatch} from "../model/networkSessionsWatch";

export class NetworkSessionsView {
    private readonly collaborators: HTMLElement;
    private readonly empty: HTMLElement;
    private readonly list: HTMLElement;
    private readonly watch: NetworkSessionsWatch;

    public constructor(private readonly element: HTMLElement, private readonly workspace: EditorWorkspace) {
        const document = element.ownerDocument;
        this.collaborators = createElement(document, "div", "collaborators");
        this.empty = createElement(document, "p", "panel-placeholder", NO_MULTIPLAYER_TEXT);
        this.list = createElement(document, "div", "network-sessions");
        element.replaceChildren(this.collaborators, this.empty, this.list);
        this.watch = new NetworkSessionsWatch(workspace);
        this.watch.onChange(() => this.render());
        workspace.on("collaborators", () => this.renderCollaborators());
        this.render();
        this.renderCollaborators();
    }

    public setVisible(visible: boolean): void {
        this.watch.setVisible(visible);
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
            return row;
        }));
    }
}
