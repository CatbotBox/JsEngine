import {NETWORK_CONNECTED_HOOK, NETWORK_SESSION_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {NO_MULTIPLAYER_TEXT} from "../model/networkSessionLines";
import {NetworkSessionsWatch} from "../model/networkSessionsWatch";

export class NetworkSessionsView {
    private readonly empty: HTMLElement;
    private readonly list: HTMLElement;
    private readonly watch: NetworkSessionsWatch;

    public constructor(private readonly element: HTMLElement, workspace: EditorWorkspace) {
        const document = element.ownerDocument;
        this.empty = createElement(document, "p", "panel-placeholder", NO_MULTIPLAYER_TEXT);
        this.list = createElement(document, "div", "network-sessions");
        element.replaceChildren(this.empty, this.list);
        this.watch = new NetworkSessionsWatch(workspace);
        this.watch.onChange(() => this.render());
        this.render();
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
}
