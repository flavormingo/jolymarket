import { ClobClient } from "@polymarket/clob-client";
import { Wallet } from "@ethersproject/wallet";
import { CLOB_HOST, CHAIN_ID, PRIVATE_KEY, FUNDER_ADDRESS, SIGNATURE_TYPE } from "./config.js";
import { log } from "./logger.js";
import { messages } from "./messages.js";

let clobClient: ClobClient | null = null;

export async function initializeClient(): Promise<boolean> {
    try {
        log.info(messages.INIT_WALLET);
        const signer = new Wallet(PRIVATE_KEY);

        const tempClient = new ClobClient(CLOB_HOST, CHAIN_ID, signer);
        const creds = await tempClient.createOrDeriveApiKey();

        clobClient = new ClobClient(CLOB_HOST, CHAIN_ID, signer, creds, SIGNATURE_TYPE, FUNDER_ADDRESS);
        log.success(messages.INIT_SUCCESS);
        return true;
    } catch (error) {
        log.error(`${messages.INIT_FAILED}: ${error}`);
        return false;
    }
}

export function getClient(): ClobClient | null {
    return clobClient;
}

export function isClientReady(): boolean {
    return clobClient !== null;
}
