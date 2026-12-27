import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {DeviceHint} from "../input/deviceHint";
import type {Int} from "../scene/fieldTypeAliases";

export const DEFAULT_JOIN_PORT = 7777;
export const DEFAULT_KEPT_RECENT_ADDRESSES = 4;

const DEFAULT_TEXT_COLUMNS = 48;
const DEFAULT_HOST_NOTE = "{host} starts a server on port {port} for friends on your network";

export class CoopHostNote implements DeviceHint {
    public keys = DEFAULT_HOST_NOTE;
    public pad = DEFAULT_HOST_NOTE;
    public touch = DEFAULT_HOST_NOTE;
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
}

export function coopSettingsOf(world: World): CoopSettings {
    return world.resources.getOrCreate(CoopSettings);
}
