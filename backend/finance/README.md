# Shared financial protocol

CommonJS exports: `uuid`, `canonical`, `intent`, `intentHash`, `validateAuthorization`, `signAuthorization`, `seal`, `open`, `createCodec`, `financeSchema`, `enqueue`, `reply`, `createBus`.

`uuid(value)` returns a boolean. `validateAuthorization(envelope, publicKey, {allowExpired=false, now=Date.now()})` returns the authenticated payload or throws. `intentHash` excludes authorization issuance metadata. Ticket IDs must already be sorted and unique. RSA keys must have at least 3072 bits.

Key files under `FINANCE_KEYS_DIR`:

- `<service>/sign-public.pem` and `<service>/encrypt-public.pem` for all four services.
- Local service only: `<service>/sign-private.pem`, `<service>/encrypt-private.pem`.
- `identity/authorization-public.pem` for consumers; `identity/authorization-private.pem` only for identity. This distinct authorization key is loaded by callers.

`createCodec(service, dir)` loads keys and returns `{service, seal(to,type,body,correlationId?), open(envelope)}`. Low-level `seal(header,body,signPrivateKey,recipientEncryptPublicKey)` and `open(envelope,senderSignPublicKey,recipientEncryptPrivateKey,recipientService?)` are also exported.

`financeSchema(db)` creates the shared tables idempotently. Call it from migrations, before starting the bus. `enqueue(db,codec,to,type,body,correlationId?)` must use the caller's active transaction for financial mutations. `reply(db,codec,message,body)` preserves the lookup correlation.

`createBus({pool,service,codec,handler,amqpUrl?,caFile?,onError?})` defaults connection settings to `AMQP_URL` and `AMQP_CA_FILE`. Only verified TLS (`amqps:`) is accepted. `start()` starts background connection/reconnection without blocking HTTP startup. `stop()` closes the connection and rejects pending RPCs. `handler(db,{header,body})` receives an active transaction: do not commit, roll back, or release it. Throw to roll back and requeue. Inbox insertion, handler mutation, and outgoing outbox writes commit before acknowledgement.

Provision durable topic exchange `finance` and durable queues `finance.identity`, `finance.store`, `finance.payments`, `finance.bank`, bound with each service name as routing key. Runtime never configures topology. Each account needs read permission for its queue and write permission on `finance`, with topic permissions limiting its legitimate recipients. Invalid messages are rejected without requeue; a deployment DLX may retain them for inspection.

Outbox publications use persistent messages and publisher confirms. Unroutable publications retain their pending outbox rows and reconnect. Crashes between broker confirmation and SQL publication marking may duplicate the original message ID; the recipient's transactional inbox suppresses repeat effects. Outbox and inbox require a retention policy based on business recovery guarantees; do not prune pending entries.

`request(to,type,body,timeoutMs=4000)` supports only identity-to-store `OrderLookup`. It durably enqueues the lookup and correlates its authenticated reply in memory. Timeout does not delete durable messages or mutate money/stock. A retry creates a fresh lookup/correlation, so previously consumed replies cannot prevent retry recovery. Business commands must use `enqueue`, never RPC.

Run `npm test`. These unit tests do not claim a live RabbitMQ or MySQL integration run.
