import {afterEach, beforeEach, describe, expect, test} from "../../engine/testing/harness";
import type * as Fs from "fs";
import type * as Https from "https";
import type {AddressInfo} from "net";
import type * as Path from "path";
import {certificateFingerprint} from "../../editor/desktop";
import {pinnedServerTls} from "./pinnedServerTls";

const fs = require("fs") as typeof Fs;
const https = require("https") as typeof Https;
const path = require("path") as typeof Path;

const TLS_FIXTURES = path.join(__dirname, "..", "..", "..", "tests", "support", "tls");
const CERTIFICATE = fs.readFileSync(path.join(TLS_FIXTURES, "shareTest.cert.pem"), "utf8");
const PRIVATE_KEY = fs.readFileSync(path.join(TLS_FIXTURES, "shareTest.key.pem"), "utf8");
const FINGERPRINT = certificateFingerprint(CERTIFICATE);
const OTHER_FINGERPRINT = FINGERPRINT.replace(/^../, FINGERPRINT.startsWith("00") ? "11" : "00");
const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const HTTP_OK = 200;

let server: Https.Server;
let origin = "";

async function failureOf(work: Promise<unknown>): Promise<string> {
    try {
        await work;
        return "";
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
}

beforeEach(async () => {
    server = https.createServer({cert: CERTIFICATE, key: PRIVATE_KEY}, (_request, response) => {
        response.writeHead(HTTP_OK);
        response.end();
    });
    await new Promise<void>(listening => server.listen(ANY_FREE_PORT, LOOPBACK, listening));
    origin = `https://${LOOPBACK}:${(server.address() as AddressInfo).port}`;
});

afterEach(() => {
    server.close();
});

describe("pinning a sharing editor's certificate", () => {
    test("the certificate the server presents is trusted when its fingerprint matches the pin, in any form the pin is typed", async () => {
        const pinned = await pinnedServerTls(origin, FINGERPRINT.replace(/:/g, "").toLowerCase());
        expect(certificateFingerprint(pinned.ca)).toBe(FINGERPRINT);
        expect(pinned.checkServerIdentity(LOOPBACK, {fingerprint256: FINGERPRINT})).toBeUndefined();
        expect(pinned.checkServerIdentity(LOOPBACK, {fingerprint256: OTHER_FINGERPRINT}) instanceof Error).toBe(true);
    });

    test("a server presenting another certificate is refused, naming the fingerprint it presented", async () => {
        const failure = await failureOf(pinnedServerTls(origin, OTHER_FINGERPRINT));
        expect(failure.includes(`fingerprint is ${FINGERPRINT}, not the --fingerprint ${OTHER_FINGERPRINT}`)).toBe(true);
    });
});
