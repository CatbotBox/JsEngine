import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {DeviceHint} from "../input/deviceHint";
import type {Int} from "../scene/fieldTypeAliases";
import type {MatchRefusal} from "./quickPlay/matchProtocol";

export const DEFAULT_JOIN_PORT = 7777;
export const DEFAULT_KEPT_RECENT_ADDRESSES = 4;

const DEFAULT_TEXT_COLUMNS = 48;
const DEFAULT_HOST_NOTE = "{host} starts a server on port {port} for friends on your network";
const DEFAULT_QUICK_PLAY_NOTE = "{quickPlay} joins other players on this site";

export class CoopHostNote implements DeviceHint {
    public keys = DEFAULT_HOST_NOTE;
    public pad = DEFAULT_HOST_NOTE;
    public touch = DEFAULT_HOST_NOTE;
}

export class CoopQuickPlayNote implements DeviceHint {
    public keys = DEFAULT_QUICK_PLAY_NOTE;
    public pad = DEFAULT_QUICK_PLAY_NOTE;
    public touch = DEFAULT_QUICK_PLAY_NOTE;
}

export class CoopMatchTexts implements Readonly<Record<MatchRefusal, string>> {
    public note = new CoopQuickPlayNote();
    public finding = "finding a match...";
    public outdated = "This page is older than the server, so reload it to play.";
    public full = "This match is full.";
    public ended = "This match is over.";
    public busy = "Every match is taken right now, so try again in a few minutes.";
    public tooSoon = "That was one try too many, so wait a little and try again.";
    public failed = "The match could not be joined, so try again in a moment.";
    public endedInPlay = "The match ended.";
    public connectionLost = "Lost the connection to the match: {detail}";
}

export class CoopSettings extends Resource {
    public defaultPort: Int = DEFAULT_JOIN_PORT;
    public keptRecentAddresses: Int = DEFAULT_KEPT_RECENT_ADDRESSES;
    public ownServerAddress = "your server";
    public unknownAddress = "the server";
    public noLanAddress = "port {port}, no network found";
    public joinFailedHeading = "COULD NOT JOIN";
    public hostFailedHeading = "COULD NOT HOST";
    public disconnectedHeading = "DISCONNECTED";
    public refused = "No server answered at {address}. Check the address, that the host is running and that port {port} is open on their firewall.";
    public timedOut = "{address} did not answer in time.";
    public closedByHost = "{address} closed the connection.";
    public versionMismatch = "{address} runs a different version. Everyone needs the same build.";
    public failed = "The connection to {address} failed: {detail}";
    public hostEnded = "The host ended the session.";
    public connectionLost = "Lost the connection to the host: {detail}";
    public textColumns: Int = DEFAULT_TEXT_COLUMNS;
    public padCharacters = "0123456789.:abcdefghijklmnopqrstuvwxyz-";
    public addressSeparator = ", ";
    public recent = "recent: {addresses}";
    public hostNote = new CoopHostNote();
    public hostUnavailable = "HOST is off. {reason}";
    public noLocalServer = "This build can't run a server. Host from the desktop or terminal version.";
    public startingServer = "starting a server on port {port}...";
    public connecting = "connecting to {address}...";
    public match = new CoopMatchTexts();
}

export function coopSettingsOf(world: World): CoopSettings {
    return world.resources.getOrCreate(CoopSettings);
}
