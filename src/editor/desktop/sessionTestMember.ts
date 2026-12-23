import type {NetworkClientTransport, NetworkCloseReason} from "../../engine/network";
import {connectToRoom, NetworkRoomClient} from "../../engine/network/room";
import type {NetworkMessageLink, Repeat} from "../../engine/network/room";
import {COLLAB_LINK_SETTINGS, COLLAB_PROTOCOL_VERSION, isCollabGreeting, isCollabNews, isCollabPresence, isCollabRole} from "../project/collabProtocol";
import type {CollabGreeting, CollabNews, CollabPresence, CollabRequest, CollabRole} from "../project/collabProtocol";

const WAIT_TIMEOUT_MS = 5_000;
const POLL_MS = 5;

export async function waitUntil(condition: () => boolean): Promise<boolean> {
    const deadline = performance.now() + WAIT_TIMEOUT_MS;
    while (!condition()) {
        if (performance.now() > deadline) return false;
        await new Promise(done => setTimeout(done, POLL_MS));
    }
    return true;
}

export class SessionTestMember {
    public readonly news: CollabNews[] = [];
    public readonly refusals: string[] = [];
    public readonly closes: NetworkCloseReason[] = [];
    public readonly room: NetworkRoomClient<CollabPresence, CollabRole, CollabNews, CollabGreeting, CollabRequest>;
    private readonly link: NetworkMessageLink;

    public constructor(transport: NetworkClientTransport, url: string, name: string, linkSettings = COLLAB_LINK_SETTINGS, repeat?: Repeat) {
        this.room = new NetworkRoomClient<CollabPresence, CollabRole, CollabNews, CollabGreeting, CollabRequest>({
            version: COLLAB_PROTOCOL_VERSION, name, isPresence: isCollabPresence, isRole: isCollabRole, isBody: isCollabNews, isGreeting: isCollabGreeting,
        }, {received: news => this.news.push(news), refused: reason => this.refusals.push(reason)});
        this.link = connectToRoom(this.room, transport, url, reason => this.closes.push(reason), {settings: linkSettings, repeat});
    }

    public get ended(): boolean {
        return this.refusals.length > 0 || this.closes.length > 0;
    }

    public get names(): string {
        return this.room.members.map(member => member.name).join();
    }

    public async sees(names: string): Promise<boolean> {
        return await waitUntil(() => this.names === names);
    }

    public leave(): void {
        this.link.close();
    }
}
