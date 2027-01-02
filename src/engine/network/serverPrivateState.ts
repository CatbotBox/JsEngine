import type {Component} from "../core/component";
import {Resource} from "../core/resource";
import type {NetworkLink} from "./networkLink";
import {NetworkLinkState} from "./networkLink";
import type {NetworkServerConnection} from "./networkServer";
import type {PrivateComponentLayout} from "./privateLayout";
import {LARGEST_PRIVATE_NEWS_BYTES, OutgoingParts} from "./privateParts";
import {encodedPrivateState, PrivateNews} from "./privateState";
import type {PrivateEntry} from "./privateState";
import type {PrivateViewers} from "./privateViewers";
import {SharedPrivateState} from "./sharedPrivateState";

interface SentState {
    readonly ghostId: number;
    readonly component: PrivateComponentLayout;
    version: number;
    readonly serial: number;
    seenRound: number;
}

interface Sending {
    readonly parts: OutgoingParts;
    readonly entries: readonly PrivateEntry[];
}

interface OwnerState {
    readonly link: NetworkLink;
    readonly sent: Map<string, SentState>;
    readonly news: PrivateEntry[];
    round: number;
    seenTick: number;
    isDue: boolean;
    sending: Sending | undefined;
    isOversizeReported: boolean;
}

const FIRST_ROUND = 0;
const NO_TICK = -1;
const NOT_KNOWN = 0;
const NO_SERIAL = 0;
const KIND_BYTES = 1;
const NO_ENTRIES: readonly PrivateEntry[] = [];

function keyOf(ghostId: number, {index}: PrivateComponentLayout): string {
    return `${ghostId} ${index}`;
}

export class ServerPrivateState extends Resource {
    private readonly owners = new Map<number, OwnerState>();
    private readonly shared = new SharedPrivateState();
    private tick = NO_TICK;

    public begin(connections: readonly NetworkServerConnection[], tick: number, ticksBetween: number, viewers: PrivateViewers): void {
        this.tick = tick;
        this.shared.cleanUp(tick);
        for (const {id, link} of connections) {
            let owner = this.owners.get(id);
            if (owner?.link !== link) this.owners.set(id, owner = {link, sent: new Map(), news: [], round: FIRST_ROUND, seenTick: tick, isDue: false, sending: undefined, isOversizeReported: false});
            owner.seenTick = tick;
            owner.isDue = link.state === NetworkLinkState.Open && owner.sending === undefined && (viewers.takeChanged(id) || (id + tick) % ticksBetween === 0);
            if (owner.isDue) owner.round++;
        }
        for (const [id, {seenTick}] of this.owners) if (seenTick !== tick) this.owners.delete(id);
    }

    public isDueFor(connectionId: number): boolean {
        return this.owners.get(connectionId)?.isDue === true;
    }

    public ownerSerialOf(ghostId: number, component: PrivateComponentLayout, connectionId: number): number {
        return this.shared.ownerSerialOf(ghostId, component, connectionId, this.tick);
    }

    public show(connectionId: number, ghostId: number, component: PrivateComponentLayout, instance: Component, serial: number): void {
        const owner = this.owners.get(connectionId)!, key = keyOf(ghostId, component), sent = owner.sent.get(key), {version, whole, changesSince} = this.shared.snapshotOf(ghostId, component, instance, this.tick);
        const changes = sent === undefined || sent.version === NOT_KNOWN || sent.serial !== serial ? undefined : changesSince(sent.version);
        owner.sent.set(key, {ghostId, component, version, serial, seenRound: owner.round});
        if (changes === undefined) owner.news.push({ghostId, component, news: PrivateNews.Whole, value: whole});
        else for (const change of changes) owner.news.push({ghostId, component, news: PrivateNews.Change, value: change});
    }

    public finishRound(connectionId: number): void {
        const owner = this.owners.get(connectionId)!;
        for (const [key, {ghostId, component, seenRound}] of owner.sent) {
            if (seenRound === owner.round) continue;
            owner.sent.delete(key);
            owner.news.push({ghostId, component, news: PrivateNews.Forget, value: null});
        }
        this.beginSending(connectionId, owner, owner.news.splice(0));
    }

    public entriesBeingSentTo(connectionId: number): readonly PrivateEntry[] {
        return this.owners.get(connectionId)?.sending?.entries ?? NO_ENTRIES;
    }

    public giveUpSending(connectionId: number): void {
        const owner = this.owners.get(connectionId)!;
        this.tellAgain(connectionId, owner.sending!.entries);
        owner.sending = undefined;
        owner.isDue = true;
        owner.round++;
    }

    public nextPartFor({id, link}: Pick<NetworkServerConnection, "id" | "link">): Uint8Array | undefined {
        const owner = this.owners.get(id);
        if (owner?.sending === undefined || link.state !== NetworkLinkState.Open) return undefined;
        const {parts} = owner.sending, part = parts.next(link.maxPayloadBytes - KIND_BYTES);
        if (parts.isDone) owner.sending = undefined;
        return part;
    }

    private beginSending(connectionId: number, owner: OwnerState, entries: readonly PrivateEntry[]): void {
        if (entries.length === 0) return;
        const news = encodedPrivateState(entries);
        if (news.length <= LARGEST_PRIVATE_NEWS_BYTES) {
            owner.sending = {parts: new OutgoingParts(news), entries};
            return;
        }
        if (entries.length > 1) {
            const half = Math.ceil(entries.length / 2), later = entries.slice(half);
            this.tellAgain(connectionId, later);
            this.beginSending(connectionId, owner, entries.slice(0, half));
            return;
        }
        this.tellAgain(connectionId, entries);
        if (owner.isOversizeReported) return;
        owner.isOversizeReported = true;
        const [{component, ghostId}] = entries;
        console.error(`PrivateSendSystem: ${component.schema.name} of ghost ${ghostId} takes ${news.length} bytes, more than the ${LARGEST_PRIVATE_NEWS_BYTES} that private state may take; connection ${connectionId} doesn't see it until it is smaller`);
    }

    private tellAgain(connectionId: number, unsent: readonly PrivateEntry[]): void {
        const {sent} = this.owners.get(connectionId)!;
        for (const {ghostId, component} of unsent) {
            const key = keyOf(ghostId, component), {seenRound, serial} = sent.get(key) ?? {seenRound: FIRST_ROUND, serial: NO_SERIAL};
            sent.set(key, {ghostId, component, version: NOT_KNOWN, serial, seenRound});
        }
    }
}
