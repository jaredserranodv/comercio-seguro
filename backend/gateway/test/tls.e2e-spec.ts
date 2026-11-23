import { test } from 'node:test';
import assert from 'node:assert/strict';
import { get } from 'node:https';
import { ClientRequest } from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from '../src/create-app';

test('HTTPS funciona con CA local y rechaza confianza ausente y nombre incorrecto', async () => {
  const app = await createApp();
  await app.listen(0, '127.0.0.1');
  try {
    const address = app.getHttpServer().address();
    const ca = readFileSync(resolve('../../infra/tls/generated/ca.pem'));
    const request = (trust: boolean, servername = 'localhost') => new Promise<string>((resolve, reject) => {
      get({ hostname: '127.0.0.1', port: address.port, path: '/health', servername,
        ...(trust ? { ca } : {}), timeout: 2000 }, response => {
        let body = '';
        response.on('data', chunk => body += chunk);
        response.on('end', () => resolve(body));
      }).on('error', reject).on('timeout', function (this: ClientRequest) { this.destroy(new Error('timeout')); });
    });
    assert.deepEqual(JSON.parse(await request(true)), { status: 'ok', service: 'gateway' });
    await assert.rejects(request(false), (error: NodeJS.ErrnoException) =>
      ['UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'].includes(error.code ?? ''));
    await assert.rejects(request(true, 'wrong.example'), { code: 'ERR_TLS_CERT_ALTNAME_INVALID' });
  } finally { await app.close(); }
});
