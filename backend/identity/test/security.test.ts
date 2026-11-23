import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { validate } from '../src/validation';
import { Passwords } from '../src/passwords';
import { Tokens } from '../src/tokens';

test('registro normaliza correo y rechaza asignación de rol y datos inválidos', () => {
  const data = {name:' Ana ',email:' ANA@EXAMPLE.COM ',password:'una clave segura'};
  assert.deepEqual(validate('register',data),{name:'Ana',email:'ana@example.com',password:data.password});
  for (const bad of [{...data,role:'admin'},{...data,password:'corta'},{...data,email:'mal'},{...data,name:' '},null,[]]) {
    assert.throws(()=>validate('register',bad));
  }
  assert.equal(validate('login',{email:' ANA@EXAMPLE.COM ',password:'una clave segura'}).email,'ana@example.com');
});
test('Argon2id usa salt distinto y verifica sin transformar contraseña', async () => {
  const passwords = new Passwords();
  const hash = await passwords.hash(' contraseña larga ');
  assert.match(hash,/^\$argon2id\$/);
  assert.notEqual(hash,await passwords.hash(' contraseña larga '));
  assert.equal(await passwords.verify(hash,' contraseña larga '),true);
  assert.equal(await passwords.verify(hash,'contraseña larga'),false);
});
test('JWT fija identidad y audiencia, rechaza alteración y respeta fin absoluto',async()=>{
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  const tokens=new Tokens(privateKey,publicKey);
  const jwt=await tokens.issue('user','session',1000,1100);
  const claims=await tokens.verify(jwt,1050);
  assert.equal(claims.sub,'user'); assert.equal(claims.sid,'session');
  assert.equal(claims.exp,1100); assert.equal(claims.role,'buyer');
  await assert.rejects(tokens.verify(jwt,1100));
  const [head,body,signature]=jwt.split('.');
  await assert.rejects(tokens.verify(`${head}.${Buffer.from('{"sub":"other"}').toString('base64url')}.${signature}`,1050));
  const {SignJWT}=await import('jose');
  for (const [issuer,audience,algorithm] of [['wrong','comercio-api','RS256'],['comercio-identity','wrong','RS256'],['comercio-identity','comercio-api','RS512']]) {
    const bad=await new SignJWT({sid:'session',role:'buyer'}).setProtectedHeader({alg:algorithm}).setSubject('user').setJti('id').setIssuedAt(1000).setExpirationTime(1900).setIssuer(issuer).setAudience(audience).sign(privateKey);
    await assert.rejects(tokens.verify(bad,1050));
  }
});
