import type {Component} from "../core/component";
import {Resource} from "../core/resource";
import type {NetworkLink} from "./networkLink";
import {NetworkLinkState} from "./networkLink";
import type {NetworkServerConnection} from "./networkServer";
import type {PrivateComponentLayout} from "./privateLayout";
import {LARGEST_PRIVATE_NEWS_BYTES, OutgoingParts} from "./privateParts";
import {encodedPrivateState, PrivateNews} from "./privateState";
import type {PrivateEntry} from "./privateState";
import {plainRecordOf, takeRecordChange, UNCHANGED} from "./privateValues";
import type {PlainValue} from "./privateValues";
import {OWNER_SERIAL} from "./privateViewers";
import type {PrivateViewers} from "./privateViewers";

type PlainRecord = {[key: string]: PlainValue};

interface SentState {
    readonly ghostId: number;
    readonly component: PrivateComponentLayout;
    known: PlainRecord | undefined;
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
const NOT_KNOWN = undefined;
const KIND_BYTES = 1;
const NO_ENTRIES: readonly PrivateEntry[] = [];

function keyOf(ghostId: number, {index}: PrivateComponentLayout): string {
    return `${ghostId} ${index}`;
}

export class ServerPrivateState extends Resource {
    private readonly owners = new Map<number, OwnerState>();

    public begin(connections: readonly NetworkServerConnection[], tick: number, ticksBetween: number, viewers: PrivateViewers): void {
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

    public show(connectionId: number, ghostId: number, component: PrivateComponentLayout, instance: Component, serial: number): void {
        const owner = this.owners.get(connectionId)!, key = keyOf(ghostId, component), {schema} = component, sent = owner.sent.get(key), record = instance as unknown as Record<string, unknown>;
        if (sent?.known === undefined || sent.serial !== serial) {
            const known = plainRecordOf(schema.fields, record, schema.name);
            owner.sent.set(key, {ghostId, component, known, serial, seenRound: owner.round});
            owner.news.push({ghostId, component, news: PrivateNews.Whole, value: structuredClone(known)});
            return;
        }
        sent.seenRound = owner.round;
        const change = takeRecordChange(schema.fields, record, sent.known, schema.name);
        if (change !== UNCHANGED) owner.news.push({ghostId, component, news: PrivateNews.Change, value: change});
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
            const key = keyOf(ghostId, component), {seenRound, serial} = sent.get(key) ?? {seenRound: FIRST_ROUND, serial: OWNER_SERIAL};
            sent.set(key, {ghostId, component, known: NOT_KNOWN, serial, seenRound});
        }
    }
}
