import https from 'node:https';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHandler} from './server.mjs';
const tls=process.env.TLS_DIR??fileURLToPath(new URL('../infra/tls/generated/',import.meta.url));
const port=Number(process.env.PORT??18448);
const server=https.createServer({key:readFileSync(resolve(tls,'server-key.pem')),cert:readFileSync(resolve(tls,'server.pem')),minVersion:'TLSv1.2',requestTimeout:15000,headersTimeout:10000},createHandler({
 upstream:process.env.GATEWAY_URL??'https://127.0.0.1:18443',
 ca:readFileSync(process.env.GATEWAY_CA_FILE??resolve(tls,'ca.pem')),
 origin:process.env.WALLET_ORIGIN??`https://localhost:${port}`,
}));
server.listen(port,process.env.BIND_HOST??'127.0.0.1',()=>console.log(`Wallet Web lista en https://localhost:${port}`));
