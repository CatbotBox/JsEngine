import type {NetworkClientTransport, NetworkTransportConnection, NetworkTransportHandlers} from "../network/networkTransport";

export class RoutedClientTransport implements NetworkClientTransport {
    public readonly requestedUrls: string[] = [];

    public constructor(private readonly target: NetworkClientTransport, private readonly targetUrl: string) {
    }

    public connect(url: string, handlers: NetworkTransportHandlers): NetworkTransportConnection {
        this.requestedUrls.push(url);
        return this.target.connect(this.targetUrl, handlers);
    }
}
