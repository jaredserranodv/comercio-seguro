import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPrivateKey, createPublicKey } from "node:crypto";
import { database } from "./database";
import { MysqlStore } from "./mysql-store";
import { Passwords } from "./passwords";
import { Tokens } from "./tokens";
import { PaymentAuthorization } from "./payment-authorization";
import { Auth } from "./auth";
import { createIdentityApp } from "./app";
async function main() {
  const directory =
    process.env.IDENTITY_KEYS_DIR ??
    resolve(__dirname, "../../../../infra/tls/identity-generated");
  const file = (name: string) => readFileSync(resolve(directory, name));
  const pool = database(),
    passwords = new Passwords();
  let bus:any;
  try {
    const [versions] = await pool.query<any[]>(
      "SELECT version FROM schema_migrations WHERE version=1",
    );
    if (!versions.length) throw new Error("Migración pendiente");
    const auth = new Auth(
      new MysqlStore(pool),
      passwords,
      new Tokens(
        createPrivateKey(file("jwt-private.pem")),
        createPublicKey(file("jwt-public.pem")),
      ),
      await passwords.hash("not-a-real-account-" + Date.now()),
    );
    let payments:PaymentAuthorization|undefined;
    if(process.env.FINANCE_ENABLED==='1') {
      const finance=require(resolve(__dirname,'../../../finance'));
      const keys=process.env.FINANCE_KEYS_DIR!;
      const codec=finance.createCodec('identity',keys);
      bus=finance.createBus({pool,service:'identity',codec,handler:async()=>{throw new Error('Unexpected identity command');}});
      await bus.start();
      payments=new PaymentAuthorization(auth,bus,createPrivateKey(readFileSync(resolve(keys,'identity/authorization-private.pem'))));
    }
    const app = await createIdentityApp(auth, {
      key: file("identity-key.pem"),
      cert: file("identity.pem"),
      ca: file("client-ca.pem"),
      requestCert: true,
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
    },payments);
    app.enableShutdownHooks();
    const server = app.getHttpServer();
    server.requestTimeout = 10000;
    server.headersTimeout = 5000;
    server.on("close", () => {
      void Promise.resolve(bus?.stop()).then(()=>pool.end());
    });
    await app.listen(Number(process.env.PORT ?? 18444), "0.0.0.0");
    console.log("Identidad lista (mTLS)");
  } catch (error) {
    await bus?.stop();
    await pool.end();
    throw error;
  }
}
main().catch(() => {
  console.error(
    "Identidad no pudo iniciar; revisar migración, configuración y certificados.",
  );
  process.exitCode = 1;
});
