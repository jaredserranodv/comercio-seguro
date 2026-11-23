import { createApp } from "./create-app";

async function main() {
  const app = await createApp();
  app.enableShutdownHooks();
  await app.listen(Number(process.env.PORT ?? 18443), process.env.BIND_HOST ?? "127.0.0.1");
  console.log(`Gateway listo en ${await app.getUrl()}`);
}
main().catch(() => {
  console.error("No se pudo iniciar el gateway. Revisa certificados y puerto.");
  process.exitCode = 1;
});
