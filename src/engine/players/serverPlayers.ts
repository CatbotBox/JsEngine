import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {PlayerProof} from "../network/clientIdentity";
import {NetworkRejectReason} from "../network/networkMessages";
import type {AdmittedPlayer, MoveCode, PlayerChallenge, ServerIdentity} from "../network/serverIdentity";
import {LimitedRequests} from "../online/limitedRequests";
import {widerNetworkKeyOf} from "../online/onlineAddress";
import {MoveCodes} from "./moveCodes";
import {bytesOfHex, firstPlayerIdOf, hexOf, PLAYER_HASH_BYTES, PLAYER_NONCE_BYTES, playerTagOf, provesPlayer, randomBytes, sameBytes} from "./playerCredential";
import {MemoryPlayerKeyStore} from "./playerKeyStore";
import type {PlayerKeyStore} from "./playerKeyStore";
import {playerSettingsOf} from "./playerSettings";
import type {PlayerSettings} from "./playerSettings";

const MS_PER_SECOND = 1000;
const MINUTE_MS = 60 * MS_PER_SECOND;
const MOVE_WINDOW_MS = 10 * MINUTE_MS;
const NEW_PLAYER_WINDOW_MS = 60 * MINUTE_MS;
const NO_MOVE_CODE = "";
const MOST_ACTIVE_PLAYERS = 4096;
const WIDE_NETWORK_ALLOWANCE_FACTOR = 16;
const HAS_MOVED = true;
const STILL_PLAYS = false;
const FAIR_SHARE = true;
const HARD_TOTAL = false;

interface PlayingPlayer {
    readonly verifier: string;
    readonly playerId: string;
}

class ActivePlayers {
    private readonly byTag = new Map<string, PlayingPlayer>();

    public constructor(private readonly mostKept: number) {
    }

    public has(tag: string): boolean {
        return this.byTag.has(tag);
    }

    public mostRecent(tag: string): PlayingPlayer | undefined {
        const found = this.byTag.get(tag);
        if (found === undefined) return undefined;
        this.byTag.delete(tag);
        this.byTag.set(tag, found);
        return found;
    }

    public keep(tag: string, player: PlayingPlayer): void {
        this.byTag.delete(tag);
        this.byTag.set(tag, player);
        if (this.byTag.size > this.mostKept) this.byTag.delete(this.byTag.keys().next().value!);
    }

    public forget(tag: string): void {
        this.byTag.delete(tag);
    }
}

export class PlayerKeyPlace extends Resource {
    public constructor(public readonly store: PlayerKeyStore = new MemoryPlayerKeyStore()) {
        super();
    }
}

export class ServerPlayers extends Resource implements ServerIdentity {
    public readonly rejoinMs: number;
    private readonly codes: MoveCodes;
    private readonly codeRequests: LimitedRequests;
    private readonly moveTries: LimitedRequests;
    private readonly moveTriesEachWideNetwork: LimitedRequests;
    private readonly newPlayers: LimitedRequests;
    private readonly newPlayersEachWideNetwork: LimitedRequests;
    private readonly active = new ActivePlayers(MOST_ACTIVE_PLAYERS);

    public constructor(settings: PlayerSettings, private readonly storeNow: () => PlayerKeyStore, now: () => number) {
        super();
        this.rejoinMs = settings.rejoinSeconds * MS_PER_SECOND;
        this.codes = new MoveCodes(now, settings.moveCodeMinutes);
        this.codeRequests = new LimitedRequests({perClient: settings.moveCodesEachPlayer, total: Number.POSITIVE_INFINITY, windowMs: MOVE_WINDOW_MS}, now);
        this.moveTries = new LimitedRequests({perClient: settings.moveTriesEachAddress, total: settings.moveTriesInTotal, windowMs: MOVE_WINDOW_MS}, now);
        this.moveTriesEachWideNetwork = new LimitedRequests({perClient: settings.moveTriesEachAddress * WIDE_NETWORK_ALLOWANCE_FACTOR, total: Number.POSITIVE_INFINITY, windowMs: MOVE_WINDOW_MS}, now);
        this.newPlayers = new LimitedRequests({perClient: settings.newPlayersEachAddress, total: settings.newPlayersInTotal, windowMs: NEW_PLAYER_WINDOW_MS}, now);
        this.newPlayersEachWideNetwork = new LimitedRequests({perClient: settings.newPlayersEachAddress * WIDE_NETWORK_ALLOWANCE_FACTOR, total: Number.POSITIVE_INFINITY, windowMs: NEW_PLAYER_WINDOW_MS}, now);
    }

    public challengeFor(tag: Uint8Array): PlayerChallenge {
        const tagText = hexOf(tag);
        return {nonce: randomBytes(PLAYER_NONCE_BYTES), isKnown: this.storeNow().get(tagText) !== undefined || this.active.has(tagText)};
    }

    public admit(tag: Uint8Array, {nonce}: PlayerChallenge, {proof, verifierOrNone, moveCode}: PlayerProof, addressOrNone: string | undefined): AdmittedPlayer | NetworkRejectReason {
        const tagText = hexOf(tag), record = this.storeNow().get(tagText), playing = record ?? this.active.mostRecent(tagText);
        const verifier = playing === undefined ? verifierOrNone : bytesOfHex(playing.verifier);
        if (verifier?.length !== PLAYER_HASH_BYTES || !sameBytes(playerTagOf(verifier), tag) || !provesPlayer(proof, verifier, nonce)) return NetworkRejectReason.PlayerNotProven;
        if (record !== undefined) return record.hasMoved ? NetworkRejectReason.PlayerMoved : {playerId: record.playerId, tag};
        if (moveCode !== NO_MOVE_CODE) {
            const playerId = this.movedPlayerId(tagText, verifier, moveCode, addressOrNone);
            return typeof playerId === "number" ? playerId : {playerId, tag};
        }
        if (playing !== undefined) return {playerId: playing.playerId, tag};
        if (this.admitsRequest(this.newPlayers, this.newPlayersEachWideNetwork, addressOrNone, FAIR_SHARE) !== undefined) return NetworkRejectReason.TooManyNewPlayers;
        const playerId = firstPlayerIdOf(tag);
        this.active.keep(tagText, {verifier: hexOf(verifier), playerId});
        return {playerId, tag};
    }

    public newMoveCodeFor(tag: Uint8Array): MoveCode | undefined {
        const tagText = hexOf(tag);
        if (this.recordThatPlays(tagText) === undefined || this.codeRequests.secondsToWaitOrCount(tagText) !== undefined) return undefined;
        return this.codes.newCodeFor(tagText);
    }

    private admitsRequest(eachAddress: LimitedRequests, eachWideNetwork: LimitedRequests, addressOrNone: string | undefined, shareTotalFairly: boolean): number | undefined {
        const wideNetwork = widerNetworkKeyOf(addressOrNone), wideWait = eachWideNetwork.secondsToWait(wideNetwork);
        if (wideWait !== undefined) return wideWait;
        const addressWait = shareTotalFairly ? eachAddress.secondsToWaitOrCountFairly(addressOrNone) : eachAddress.secondsToWaitOrCount(addressOrNone);
        if (addressWait !== undefined) return addressWait;
        eachWideNetwork.count(wideNetwork);
        return undefined;
    }

    private movedPlayerId(destinationTag: string, destinationVerifier: Uint8Array, moveCode: string, addressOrNone: string | undefined): string | NetworkRejectReason {
        if (this.admitsRequest(this.moveTries, this.moveTriesEachWideNetwork, addressOrNone, HARD_TOTAL) !== undefined) return NetworkRejectReason.TooManyMoveTries;
        const oldTag = this.codes.take(moveCode), source = oldTag === undefined ? undefined : this.recordThatPlays(oldTag);
        if (oldTag === undefined || source === undefined) return NetworkRejectReason.MoveCodeWrong;
        const store = this.storeNow();
        store.set(oldTag, {verifier: source.verifier, playerId: source.playerId, hasMoved: HAS_MOVED});
        this.active.forget(oldTag);
        store.set(destinationTag, {verifier: hexOf(destinationVerifier), playerId: source.playerId, hasMoved: STILL_PLAYS});
        this.active.forget(destinationTag);
        return source.playerId;
    }

    private recordThatPlays(tag: string): PlayingPlayer | undefined {
        const record = this.storeNow().get(tag);
        if (record !== undefined) return record.hasMoved ? undefined : {verifier: record.verifier, playerId: record.playerId};
        return this.active.mostRecent(tag);
    }
}

export function serverPlayersOf(world: World): ServerPlayers {
    return world.resources.tryGet(ServerPlayers)
        ?? world.resources.insert(new ServerPlayers(playerSettingsOf(world), () => world.resources.getOrCreate(PlayerKeyPlace).store, world.platform.now));
}
