import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
test('migrador referencia solo migraciones empaquetadas de Banco',()=>{
 const source=readFileSync(resolve(__dirname,'../../src/migrate.ts'),'utf8');
 const files=[...source.matchAll(/"(\d{3}_[a-z]+\.sql)"/g)].map(m=>m[1]);
 assert.deepEqual(files,['001_bank.sql','002_redemption.sql']);for(const file of files)assert.ok(existsSync(resolve(__dirname,'../../migrations',file)));
});

