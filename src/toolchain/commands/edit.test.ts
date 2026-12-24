import {generateKeyPairSync} from "crypto";
import {mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {SharedBuilds, sharingFlags} from "../../editor/desktop";
import {DEFAULT_SHARE_PORT} from "../../editor/project/projectServerApi";
import {TERMINAL_EDITOR_MAIN, TERMINAL_EDITOR_NEEDS_BUN, terminalConnectionArguments, terminalEditorCommand} from "../launch/terminalEditorLaunch";
import {REPO_ROOT} from "../repoPaths";
import {usageErrorOf} from "../testing/cliFailures";
import {connectedOriginOf, editCommand, FINGERPRINT_NEEDS_HTTPS, pairingCodeOfInvitation, pinnedFingerprintOf, SHARE_NEEDS_PROJECT, shareTlsFilesOf, sharePortOf, TLS_NEEDS_BOTH} from "./edit";

const EDITED_PROJECT = "demo/2d";
const EDITOR_APP_PROJECT = "src/editor/app";
const REMOTE_URL = "http://192.168.1.20:8090";
const SECURE_URL = "https://192.168.1.20:8090";
const TLS_FIXTURES = join(REPO_ROOT, "tests", "support", "tls");
const TLS_FILES = {certificatePath: join(TLS_FIXTURES, "shareTest.cert.pem"), privateKeyPath: join(TLS_FIXTURES, "shareTest.key.pem")};
const FINGERPRINT = "EE:61:B5:B5:C4:15:1A:C6:74:7E:48:64:82:85:85:6B:A0:89:DB:98:A1:1C:12:C2:3C:7C:11:A6:C0:44:A5:70";

describe("jsengine edit --target terminal", () => {
    test("refuses the options of the web and window editors and every backend but cells", async () => {
        expect(await usageErrorOf(editCommand(["--target", "terminal", "--no-build"]))).toBe("--no-build applies to --target web or window only; drop it");
        expect(await usageErrorOf(editCommand(["--target", "terminal", "--smoke"]))).toBe("--smoke applies to --target window only; drop it");
        expect(await usageErrorOf(editCommand(["--target", "terminal", "--backend", "pixels"]))).toBe("the terminal renders cells only; drop --backend pixels or use --backend cells");
    });

    test("--node belongs to the terminal and says why the terminal editor needs bun", async () => {
        expect(await usageErrorOf(editCommand(["--target", "web", "--node"]))).toBe("--node applies to --target terminal only; drop it");
        expect(await usageErrorOf(editCommand(["--target", "terminal", "--node"]))).toBe(TERMINAL_EDITOR_NEEDS_BUN);
    });

    test("runs the terminal editor main under this bun, naming the edited project when there is one", () => {
        expect(terminalEditorCommand(EDITED_PROJECT)).toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--project", EDITED_PROJECT]);
        expect(terminalEditorCommand(undefined)).toEqual([process.execPath, TERMINAL_EDITOR_MAIN]);
    });

    test("--nested-project reaches the terminal editor's command line", () => {
        expect(terminalEditorCommand(EDITOR_APP_PROJECT, EDITED_PROJECT)).toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--project", EDITOR_APP_PROJECT, "--nested-project", EDITED_PROJECT]);
    });
});

describe("jsengine edit --share and --connect", () => {
    test("the terms of sharing belong to the editor of this machine's project, and --code needs --connect", async () => {
        const connected = ["--target", "terminal", "--connect", REMOTE_URL];
        for (const terms of [["--host", "0.0.0.0"], ["--port", "8091"], ["--share-builds"], ["--tls-cert", TLS_FILES.certificatePath]]) {
            expect(await usageErrorOf(editCommand([...connected, ...terms]))).toBe(`${terms[0]} applies to editing a project on this machine (not --connect) only; drop it`);
        }
        expect(await usageErrorOf(editCommand(["--target", "terminal", "--code", "ABCD"]))).toBe("--code applies to --connect only; drop it");
    });

    test("--connect runs a terminal or window editor and takes no project of this machine", async () => {
        expect(await usageErrorOf(editCommand(["--connect", REMOTE_URL]))).toBe("--connect applies to --target terminal or window (a browser opens the shared URL itself) only; drop it");
        expect(await usageErrorOf(editCommand(["--target", "terminal", "--connect", REMOTE_URL, "--project", EDITED_PROJECT]))).toBe("--project applies to editing a project on this machine (not --connect) only; drop it");
        expect(await usageErrorOf(editCommand(["--target", "terminal", "--connect", REMOTE_URL, "--share"]))).toBe("--share applies to editing a project on this machine (not --connect) only; drop it");
        expect(await usageErrorOf(editCommand(["--target", "terminal", "--connect", "ftp://host"]))).toBe(`--connect takes the URL the sharing editor printed, e.g. http://192.168.1.20:${DEFAULT_SHARE_PORT}; got "ftp://host"`);
    });

    test("--share needs a project", async () => {
        expect(await usageErrorOf(editCommand(["--share"]))).toBe(SHARE_NEEDS_PROJECT);
    });

    test("the share port is a whole number up to 65535, 8090 when not given; --connect keeps the URL's origin and takes the code out of an invitation", () => {
        expect([sharePortOf(undefined), sharePortOf("0"), sharePortOf("9000")]).toEqual([DEFAULT_SHARE_PORT, 0, 9000]);
        for (const port of ["", "x", "1.5", "-1", "65536"]) expect(() => sharePortOf(port)).toThrow(`--port must be a whole number from 0 to 65535; got "${port}"`);
        expect(connectedOriginOf(`${REMOTE_URL}/app/?backend=gpu`)).toBe(REMOTE_URL);
        expect([pairingCodeOfInvitation(`${REMOTE_URL}/app/?backend=gpu&pairing-code=ABCD-EFGH-JKMN`), pairingCodeOfInvitation(REMOTE_URL)]).toEqual(["ABCD-EFGH-JKMN", undefined]);
    });

    test("the terminal editor's command line carries the share or the connection", () => {
        expect(terminalEditorCommand(EDITED_PROJECT, undefined, sharingFlags({terms: {host: "0.0.0.0", port: DEFAULT_SHARE_PORT, builds: SharedBuilds.Allowed}, sharedFolderOrNone: "/projects/game"})))
            .toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--project", EDITED_PROJECT, "--share-host=0.0.0.0", "--share-port=8090", "--share-builds=allowed", "--share-project=/projects/game"]);
        expect(terminalEditorCommand(undefined, undefined, terminalConnectionArguments({url: REMOTE_URL, pairingCodeOrNone: "ABCD-EFGH-JKMN"})))
            .toEqual([process.execPath, TERMINAL_EDITOR_MAIN, "--connect", REMOTE_URL, "--pairing-code", "ABCD-EFGH-JKMN"]);
        expect(terminalConnectionArguments({url: SECURE_URL, fingerprintOrNone: FINGERPRINT}).slice(-2)).toEqual(["--fingerprint", FINGERPRINT]);
    });
});

describe("jsengine edit TLS and certificate pinning", () => {
    test("--tls-cert and --tls-key come together; --fingerprint belongs to --connect", async () => {
        expect(await usageErrorOf(editCommand(["--target", "terminal", "--fingerprint", FINGERPRINT]))).toBe("--fingerprint applies to --connect only; drop it");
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
