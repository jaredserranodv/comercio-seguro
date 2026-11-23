import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,generateKeyPairSync} from 'node:crypto';
import {database} from '../src/database';
import {migrate} from '../src/migrate';
import {MysqlBank} from '../src/mysql-bank';
import {Tickets} from '../src/tickets';
import {issuance} from '../src/contracts';
test('MySQL Banco: crédito único, débito atómico, idempotencia, aislamiento y rollback',async()=>{
 assert.equal(process.env.DB_NAME,'bank_test');await migrate();await migrate();
 const pool=database(),keys=generateKeyPairSync('rsa',{modulusLength:3072}),signer=new Tickets(keys.privateKey,keys.publicKey),repo=new MysqlBank(pool,signer),owner=randomUUID();
 const input=(quantity:number,key=randomUUID())=>issuance({items:[{valueCents:50000,quantity}]},key);
 try{
  const accounts=await Promise.all([repo.account(owner),repo.account(owner)]);assert.ok(accounts.every(x=>x.balanceCents===200000));
  const [credits]=await pool.query<any[]>('SELECT COUNT(*) n FROM ledger WHERE owner_id=? AND kind=?',[owner,'INITIAL']);assert.equal(credits[0].n,1);
  const key=randomUUID(),i=input(2,key),results=await Promise.all([repo.issue(owner,i),repo.issue(owner,i)]);
  assert.ok(results.every(x=>x.kind==='success'));const first=results[0];if(first.kind!=='success')throw new Error();
  assert.deepEqual(results[1].kind==='success'&&results[1].response,first.response);assert.equal((await repo.account(owner)).balanceCents,100000);
  assert.ok(first.response.tickets.every(t=>signer.verify(t)));assert.equal((await repo.issue(owner,input(1,key))).kind,'conflict');
  const failKey=randomUUID();assert.equal((await repo.issue(owner,input(3,failKey))).kind,'rejected');assert.equal((await repo.account(owner)).balanceCents,100000);
  const race=await Promise.all([repo.issue(owner,input(2)),repo.issue(owner,input(2))]);assert.equal(race.filter(x=>x.kind==='success').length,1);assert.equal((await repo.account(owner)).balanceCents,0);
  assert.equal(await repo.find(randomUUID(),first.response.tickets[0].payload.id),null);assert.equal((await repo.list(owner,50,0)).length,4);
  const fresh=database();try{assert.equal((await new MysqlBank(fresh,signer).issue(owner,i)).kind,'success');}finally{await fresh.end();}
  const rollbackOwner=randomUUID();await repo.account(rollbackOwner);
  const broken=new MysqlBank(pool,{issue:()=>{throw new Error('sign failure');}} as any);
  const rollbackInput=input(1);await assert.rejects(()=>broken.issue(rollbackOwner,rollbackInput));assert.equal((await repo.account(rollbackOwner)).balanceCents,200000);assert.equal((await repo.list(rollbackOwner,50,0)).length,0);
  assert.equal((await repo.issue(rollbackOwner,rollbackInput)).kind,'success');
  await pool.execute('UPDATE tickets SET expires_at=0 WHERE id=?',[first.response.tickets[0].payload.id]);assert.equal((await repo.find(owner,first.response.tickets[0].payload.id))?.status,'EXPIRED');
 }finally{await pool.end();}
});
