import {MessagePortClientTransport} from "../../hosts/web/messagePortClientTransport";
import {MessagePortServerTransport} from "../../hosts/web/messagePortServerTransport";
import {isNetworkSessionMessage} from "../model/networkSessionProtocol";
import type {NetworkSessionMessage} from "../model/networkSessionProtocol";

export interface NetworkSessionScope {
    addEventListener(type: "message", listener: (event: {readonly data: unknown}) => void): void;
}

export class NetworkSessionChannel {
    public readonly server = new MessagePortServerTransport();
    private joined: MessagePortClientTransport | undefined;

    public constructor(scope: NetworkSessionScope) {
        scope.addEventListener("message", event => {
            if (isNetworkSessionMessage(event.data)) this.receive(event.data);
        });
    }

    public get client(): MessagePortClientTransport | undefined {
        return this.joined;
    }

    private receive(message: NetworkSessionMessage): void {
        switch (message.kind) {
            case "join":
                if (this.joined === undefined) this.joined = new MessagePortClientTransport(message.port, {conditions: message.conditions});
                else message.port.close();
                return;
            case "accept":
                this.server.addPort(message.port);
                return;
            case "conditions":
                if (this.joined !== undefined) this.joined.conditions = message.conditions;
                return;
        }
    }
}
