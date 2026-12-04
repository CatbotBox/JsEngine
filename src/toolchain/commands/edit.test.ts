import {generateKeyPairSync} from "crypto";
import {mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {SharedBuilds} from "../../editor/desktop";
import {DEFAULT_SHARE_PORT} from "../../editor/project/projectServerApi";
import {CliError, EXIT_USAGE} from "../cliArguments";
import {TERMINAL_EDITOR_MAIN, TERMINAL_EDITOR_NEEDS_BUN, terminalConnectionArguments, terminalEditorCommand, terminalSharingArguments} from "../launch/terminalEditorLaunch";
import {REPO_ROOT} from "../repoPaths";
import {connectedOriginOf, editCommand, FINGERPRINT_NEEDS_HTTPS, pinnedFingerprintOf, SHARE_NEEDS_PROJECT, shareTlsFilesOf, sharePortOf, TLS_NEEDS_BOTH} from "./edit";

const EDITED_PROJECT = "demo/2d";
const EDITOR_APP_PROJECT = "src/editor/app";
const REMOTE_URL = "http://192.168.1.20:8090";
const SECURE_URL = "https://192.168.1.20:8090";
const TLS_FIXTURES = join(REPO_ROOT, "tests", "support", "tls");
const TLS_FILES = {certificatePath: join(TLS_FIXTURES, "shareTest.cert.pem"), privateKeyPath: join(TLS_FIXTURES, "shareTest.key.pem")};
const FINGERPRINT = "EE:61:B5:B5:C4:15:1A:C6:74:7E:48:64:82:85:85:6B:A0:89:DB:98:A1:1C:12:C2:3C:7C:11:A6:C0:44:A5:70";

async function usageErrorOf(args: readonly string[]): Promise<string> {
    try {
        await editCommand(args);
    } catch (error) {
        if (error instanceof CliError && error.exitCode === EXIT_USAGE) return error.message;
        throw error;
    }
    throw new Error(`jsengine edit ${args.join(" ")} did not fail`);
}

describe("jsengine edit --target terminal", () => {
    test("refuses the options of the page editors and every backend but cells", async () => {
        expect(await usageErrorOf(["--target", "terminal", "--no-build"])).toBe("--no-build applies to --target web or window only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--smoke"])).toBe("--smoke applies to --target window only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--backend", "pixels"])).toBe("the terminal renders cells only; drop --backend pixels or use --backend cells");
    });

    test("--node belongs to the terminal and says why the terminal editor needs bun", async () => {
        expect(await usageErrorOf(["--target", "web", "--node"])).toBe("--node applies to --target terminal only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--node"])).toBe(TERMINAL_EDITOR_NEEDS_BUN);
    });

    test("runs the terminal editor main under this bun, naming the edited project when there is one", () => {
        expect(terminalEditorCommand(EDITED_PROJECT)).toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--project", EDITED_PROJECT]);
        expect(terminalEditorCommand(undefined)).toEqual([process.execPath, TERMINAL_EDITOR_MAIN]);
    });

    test("--nested-project belongs to the engine-drawn editor and reaches the terminal editor's command line", async () => {
        expect(await usageErrorOf(["--target", "web", "--nested-project", EDITED_PROJECT])).toBe("--nested-project applies to the engine-drawn editor (--app or --target terminal) only; drop it");
        expect(terminalEditorCommand(EDITOR_APP_PROJECT, EDITED_PROJECT)).toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--project", EDITOR_APP_PROJECT, "--nested-project", EDITED_PROJECT]);
    });
});

describe("jsengine edit --share and --connect", () => {
    test("the share options need --share, and --code needs --connect", async () => {
        expect(await usageErrorOf(["--host", "0.0.0.0"])).toBe("--host applies to --share only; drop it");
        expect(await usageErrorOf(["--port", "8091"])).toBe("--port applies to --share only; drop it");
        expect(await usageErrorOf(["--share-builds"])).toBe("--share-builds applies to --share only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--code", "ABCD"])).toBe("--code applies to --connect only; drop it");
    });

    test("--connect runs a terminal or window editor and takes no project of this machine", async () => {
        expect(await usageErrorOf(["--connect", REMOTE_URL])).toBe("--connect applies to --target terminal or window (a browser opens the shared URL itself) only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--connect", REMOTE_URL, "--project", EDITED_PROJECT])).toBe("--project applies to editing a project on this machine (not --connect) only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--connect", REMOTE_URL, "--share"])).toBe("--share applies to editing a project on this machine (not --connect) only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--connect", "ftp://host"])).toBe(`--connect takes the URL the sharing editor printed, e.g. http://192.168.1.20:${DEFAULT_SHARE_PORT}; got "ftp://host"`);
    });

    test("--share needs a project", async () => {
        expect(await usageErrorOf(["--share"])).toBe(SHARE_NEEDS_PROJECT);
    });

    test("the share port is a whole number up to 65535, 8090 when not given; --connect keeps only the URL's origin", () => {
        expect([sharePortOf(undefined), sharePortOf("0"), sharePortOf("9000")]).toEqual([DEFAULT_SHARE_PORT, 0, 9000]);
        for (const port of ["", "x", "1.5", "-1", "65536"]) expect(() => sharePortOf(port)).toThrow(`--port must be a whole number from 0 to 65535; got "${port}"`);
        expect(connectedOriginOf(`${REMOTE_URL}/editor.html?x=1`)).toBe(REMOTE_URL);
    });

    test("the terminal editor's command line carries the share or the connection", () => {
        expect(terminalEditorCommand(EDITED_PROJECT, undefined, terminalSharingArguments({host: "0.0.0.0", port: DEFAULT_SHARE_PORT, builds: SharedBuilds.Allowed})))
            .toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--project", EDITED_PROJECT, "--share-host", "0.0.0.0", "--share-port", "8090", "--share-builds"]);
        expect(terminalEditorCommand(undefined, undefined, terminalConnectionArguments({url: REMOTE_URL, pairingCodeOrNone: "ABCD-EFGH-JKMN"})))
            .toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--connect", REMOTE_URL, "--pairing-code", "ABCD-EFGH-JKMN"]);
        expect(terminalSharingArguments({host: "0.0.0.0", port: DEFAULT_SHARE_PORT, builds: SharedBuilds.Refused, tlsOrNone: TLS_FILES}).slice(-4))
            .toEqual(["--share-tls-cert", TLS_FILES.certificatePath, "--share-tls-key", TLS_FILES.privateKeyPath]);
        expect(terminalConnectionArguments({url: SECURE_URL, fingerprintOrNone: FINGERPRINT}).slice(-2)).toEqual(["--fingerprint", FINGERPRINT]);
    });
});

describe("jsengine edit TLS and certificate pinning", () => {
    test("--tls-cert and --tls-key belong to --share and come together; --fingerprint belongs to --connect", async () => {
        expect(await usageErrorOf(["--tls-cert", TLS_FILES.certificatePath])).toBe("--tls-cert applies to --share only; drop it");
        expect(await usageErrorOf(["--target", "terminal", "--fingerprint", FINGERPRINT])).toBe("--fingerprint applies to --connect only; drop it");
        expect(() => shareTlsFilesOf(TLS_FILES.certificatePath, undefined)).toThrow(TLS_NEEDS_BOTH);
        expect(() => shareTlsFilesOf(undefined, TLS_FILES.privateKeyPath)).toThrow(TLS_NEEDS_BOTH);
        expect(shareTlsFilesOf(undefined, undefined)).toBeUndefined();
    });

    test("the certificate must parse and the key must be its own", () => {
        expect(shareTlsFilesOf(TLS_FILES.certificatePath, TLS_FILES.privateKeyPath)).toEqual(TLS_FILES);
        expect(() => shareTlsFilesOf(TLS_FILES.privateKeyPath, TLS_FILES.privateKeyPath)).toThrow("--tls-cert must be a PEM certificate");
        const folder = mkdtempSync(join(tmpdir(), "jsengine-tls-"));
        try {
            const otherKey = join(folder, "other.key.pem");
            writeFileSync(otherKey, generateKeyPairSync("ec", {namedCurve: "prime256v1"}).privateKey.export({type: "pkcs8", format: "pem"}));
            expect(() => shareTlsFilesOf(TLS_FILES.certificatePath, otherKey)).toThrow("--tls-key is not the private key of the --tls-cert certificate");
            expect(() => shareTlsFilesOf(join(folder, "missing.pem"), otherKey)).toThrow("--tls-cert names a file that cannot be read");
        } finally {
            rmSync(folder, {recursive: true, force: true});
        }
    });

    test("--fingerprint takes the SHA-256 fingerprint of an https:// share in any of its usual forms", () => {
        expect(pinnedFingerprintOf(undefined, REMOTE_URL)).toBeUndefined();
        expect(pinnedFingerprintOf(FINGERPRINT.replace(/:/g, "").toLowerCase(), SECURE_URL)).toBe(FINGERPRINT);
        expect(() => pinnedFingerprintOf(FINGERPRINT, REMOTE_URL)).toThrow(FINGERPRINT_NEEDS_HTTPS);
        expect(() => pinnedFingerprintOf("AB:CD", SECURE_URL)).toThrow("--fingerprint takes the certificate's SHA-256 fingerprint");
    });
});
