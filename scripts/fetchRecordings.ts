import * as fs from "fs";
import {downloadedBytes, fetchRecordings} from "./audio/fetchedRecordings";
import {recordingsFolder} from "./shopkeeper/recordingsFolder";
import {SHOP_RECORDINGS} from "./shopkeeper/shopRecordings";

fetchRecordings(fs, recordingsFolder(), SHOP_RECORDINGS, downloadedBytes).then(
    files => console.log(files.length === 0 ? "every recording is there already" : `fetched ${files.join(", ")}`),
    error => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    },
);
