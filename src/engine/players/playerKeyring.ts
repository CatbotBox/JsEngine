import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {ClientCredential, ClientIdentity} from "../network/clientIdentity";
import {NetworkClient} from "../network/networkClient";
import {NetworkRejectReason} from "../network/networkMessages";
import {saveDataOf} from "../saveData/saveData";
import type {SaveData} from "../saveData/saveData";
import {savedDocument} from "../saveData/saveDocument";
import {SAVED_TEXT, savedGuard, savedRecord} from "../saveData/savedShapes";
import {plainMoveCode} from "./moveCodes";
import {bytesOfHex, hexOf, PLAYER_KEY_BYTES, playerCredentialFor, playerProofOf, randomBytes, serverNameOf} from "./playerCredential";
import {playerSettingsOf} from "./playerSettings";

export const PlayerNotice = {
    None: "none",
    CodeWrong: "codeWrong",
    TooManyTries: "tooManyTries",
    Moved: "moved",
} as const;

export type PlayerNotice = typeof PlayerNotice[keyof typeof PlayerNotice];

interface KeptKeys {
    readonly key: string;
    readonly movingKey: string;
    readonly moveCode: string;
}

interface CachedCredential extends ClientCredential {
    readonly usedKey: string;
    readonly serverName: string;
}

interface ShownMoveCode {
    readonly code: string;
    readonly endsAtMs: number;
}

const NONE = "";
const KEY_TEXT = /^(?:[0-9a-f]{32})?$/;
const SAVED_KEY = savedGuard("a player key", (data): data is string => typeof data === "string" && KEY_TEXT.test(data));
const NO_KEYS: KeptKeys = {key: NONE, movingKey: NONE, moveCode: NONE};
export const PLAYER_KEYS_DOCUMENT = savedDocument<KeptKeys>("playerKey", savedRecord({key: SAVED_KEY, movingKey: SAVED_KEY, moveCode: SAVED_TEXT}), () => NO_KEYS);
const MS_PER_SECOND = 1000;
const KEY_WAIT_MS = 100;
const MOST_KEY_WAITS = 30;

function newKey(): string {
    return hexOf(randomBytes(PLAYER_KEY_BYTES));
}

function afterMs(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function firstKeyIn(saved: SaveData): Promise<KeptKeys> {
    for (let waits = 0; waits < MOST_KEY_WAITS; waits++) {
        const createsKey = await saved.hold(PLAYER_KEYS_DOCUMENT);
        await saved.reread();
        const kept = saved.load(PLAYER_KEYS_DOCUMENT);
        if (kept.key !== NONE) return kept;
        if (createsKey) break;
        await afterMs(KEY_WAIT_MS);
    }
    const created = {...NO_KEYS, key: newKey()};
    saved.save(PLAYER_KEYS_DOCUMENT, created);
    await saved.flush();
    return created;
}

export class PlayerKeyring extends Resource implements ClientIdentity {
    public notice: PlayerNotice = PlayerNotice.None;
    private kept: KeptKeys = NO_KEYS;
    public mustReturn = false;
    private isOpening = false;
    private shownCode: ShownMoveCode | undefined;
    private lastCredential: CachedCredential | undefined;

    public constructor(private readonly saved: SaveData, public readonly mostRejoinTries: number, private readonly now: () => number) {
        super();
    }

    public get isReady(): boolean {
        return this.kept.key !== NONE && !this.isOpening;
    }

    public get staysOnThisDevice(): boolean {
        return this.saved.failure === undefined;
    }

    public get moveCode(): string | undefined {
        return this.shownCode !== undefined && this.now() < this.shownCode.endsAtMs ? this.shownCode.code : undefined;
    }

    public get moveCodeSecondsLeft(): number {
        return this.moveCode === undefined ? 0 : Math.ceil((this.shownCode!.endsAtMs - this.now()) / MS_PER_SECOND);
    }

    public open(): void {
        if (this.isReady || this.isOpening) return;
        const kept = this.saved.load(PLAYER_KEYS_DOCUMENT);
        if (kept.key !== NONE) {
            this.kept = kept;
            return;
        }
        this.openWith(firstKeyIn(this.saved).catch(() => ({...NO_KEYS, key: newKey()})));
    }

    public credentialFor(serverUrl: string): ClientCredential | undefined {
        this.open();
        if (!this.isReady) return undefined;
        const usedKey = this.kept.movingKey || this.kept.key, serverName = serverNameOf(serverUrl), last = this.lastCredential;
        if (last?.usedKey === usedKey && last.serverName === serverName) return last;
        const credential = playerCredentialFor(bytesOfHex(usedKey), serverUrl);
        const cached: CachedCredential = {
            usedKey,
            serverName,
            tag: credential.tag,
            proofFor: (nonce, isKnown) => ({proof: playerProofOf(credential, nonce), verifierOrNone: isKnown ? undefined : credential.verifier, moveCode: this.kept.moveCode}),
        };
        return this.lastCredential = cached;
    }

    public joined(): void {
        if (this.notice === PlayerNotice.Moved) this.notice = PlayerNotice.None;
        if (this.kept.movingKey !== NONE) this.keep({...NO_KEYS, key: this.kept.movingKey});
    }

    public refused(reason: NetworkRejectReason): void {
        this.shownCode = undefined;
        if (reason === NetworkRejectReason.PlayerMoved) this.notice = PlayerNotice.Moved;
        if (reason !== NetworkRejectReason.MoveCodeWrong && reason !== NetworkRejectReason.TooManyMoveTries) return;
        this.notice = reason === NetworkRejectReason.MoveCodeWrong ? PlayerNotice.CodeWrong : PlayerNotice.TooManyTries;
        this.keep({...NO_KEYS, key: this.kept.key});
        this.mustReturn = true;
    }

    public moveCodeReceived(code: string, validMs: number): void {
        if (code === NONE) this.notice = PlayerNotice.TooManyTries;
        this.shownCode = code === NONE ? undefined : {code, endsAtMs: this.now() + validMs};
    }

    public useMoveCode(written: string): void {
        this.notice = PlayerNotice.None;
        this.openWith(this.newestKept().then(({key}) => ({key, movingKey: newKey(), moveCode: plainMoveCode(written)})));
    }

    public startOver(): void {
        this.notice = PlayerNotice.None;
        const {key} = this.kept;
        this.openWith(this.newestKept().then(newest => newest.key === key ? {...NO_KEYS, key: newKey()} : newest));
    }

    private async newestKept(): Promise<KeptKeys> {
        await this.saved.reread().catch(() => undefined);
        const newest = this.saved.load(PLAYER_KEYS_DOCUMENT);
        return newest.key === NONE ? this.kept : newest;
    }

    private openWith(opening: Promise<KeptKeys>): void {
        this.isOpening = true;
        void opening.then(opened => {
            this.keep(opened);
            this.isOpening = false;
        });
    }

    private keep(kept: KeptKeys): void {
        this.kept = kept;
        this.saved.save(PLAYER_KEYS_DOCUMENT, kept);
    }
}

export function playerKeyringOf(world: World): PlayerKeyring {
    return world.resources.tryGet(PlayerKeyring)
        ?? world.resources.insert(new PlayerKeyring(saveDataOf(world), playerSettingsOf(world).mostRejoinTries, world.platform.now));
}

export function askForMoveCode(world: World): boolean {
    return world.resources.get(NetworkClient).requestMoveCode();
}

export function moveCharacterHere(world: World, written: string): void {
    playerKeyringOf(world).useMoveCode(written);
    joinAgain(world);
}

export function startAsNewPlayer(world: World): void {
    playerKeyringOf(world).startOver();
    joinAgain(world);
}

function joinAgain(world: World): void {
    const client = world.resources.get(NetworkClient);
    if (client.latestUrlOrNone !== undefined) client.reconnect();
}
