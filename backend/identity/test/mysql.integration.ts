import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes,generateKeyPairSync} from 'node:crypto';
import {database} from '../src/database';
import {MysqlStore} from '../src/mysql-store';
import {Auth} from '../src/auth';
import {Passwords} from '../src/passwords';
import {Tokens} from '../src/tokens';

test('MySQL real: duplicados concurrentes, rotación atómica, revocación persistente y permisos',async()=>{
  assert.equal(process.env.DB_NAME,'identity_test','Ejecutar únicamente en base de pruebas separada');
  const pool=database();
  try {
    const store=new MysqlStore(pool),passwords=new Passwords();
    const keys=generateKeyPairSync('rsa',{modulusLength:2048});
    const auth=new Auth(store,passwords,new Tokens(keys.privateKey,keys.publicKey),await passwords.hash('dummy-not-a-user'));
    const email=`test-${randomUUID()}@example.com`,password='contraseña de prueba segura';
    const registrations=await Promise.allSettled([auth.register({name:'Ana',email,password}),auth.register({name:'Ana',email,password})]);
    assert.equal(registrations.filter(x=>x.status==='fulfilled').length,1);
    const rejected=registrations.find(x=>x.status==='rejected') as PromiseRejectedResult;
    assert.equal(rejected.reason.status,409);
    const user=await store.findUser(email);assert.match(user!.password_hash,/^\$argon2id\$/);
    const login=await auth.login({email,password});
    const rotations=await Promise.allSettled([auth.refresh({refreshToken:login.refreshToken}),auth.refresh({refreshToken:login.refreshToken})]);
    assert.equal(rotations.filter(x=>x.status==='fulfilled').length,1);
    assert.equal((rotations.find(x=>x.status==='rejected') as PromiseRejectedResult).reason.status,401);
    const winner=(rotations.find(x=>x.status==='fulfilled') as PromiseFulfilledResult<Awaited<ReturnType<Auth['refresh']>>>).value;
    await assert.rejects(auth.me(`Bearer ${winner.accessToken}`),{status:401});
    const freshPool=database();
    try {
      const freshAuth=new Auth(new MysqlStore(freshPool),passwords,new Tokens(keys.privateKey,keys.publicKey),await passwords.hash('dummy-not-a-user'));
      await assert.rejects(freshAuth.me(`Bearer ${winner.accessToken}`),{status:401});
    }finally{await freshPool.end();}
    const again=await auth.login({email,password});
    await auth.logout({refreshToken:again.refreshToken});
    await auth.logout({refreshToken:again.refreshToken});
    await auth.logout({refreshToken:randomBytes(32).toString('base64url')});
    await assert.rejects(auth.me(`Bearer ${again.accessToken}`),{status:401});
    for(const name of ['store','payments','bank'])await assert.rejects(pool.query(`SELECT * FROM ${name}.permission_probe`),(e:any)=>['ER_DBACCESS_DENIED_ERROR','ER_TABLEACCESS_DENIED_ERROR'].includes(e.code));
  }finally{await pool.end();}
});
