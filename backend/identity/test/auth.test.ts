import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { Auth } from '../src/auth';
import { Tokens } from '../src/tokens';
import { Passwords } from '../src/passwords';
import { MemoryStore } from './memory-store';

test('cuenta, login, rotación, reutilización, sesiones independientes y vencimiento absoluto',async()=>{
  const store=new MemoryStore(), passwords=new Passwords();
  const keys=generateKeyPairSync('rsa',{modulusLength:2048});
  let now=1000;
  const auth=new Auth(store,passwords,new Tokens(keys.privateKey,keys.publicKey),await passwords.hash('dummy-not-a-user'),()=>now);
  const input={name:'Ana',email:'ana@example.com',password:'una contraseña segura'};
  const user=await auth.register(input);
  assert.equal(user.role,'buyer'); assert.equal(Object.hasOwn(user,'password_hash'),false);
  assert.match(store.users[0].password_hash,/^\$argon2id\$/);
  await assert.rejects(auth.register(input),{status:409});
  await assert.rejects(auth.login({email:input.email,password:'otra contraseña larga'}),{status:401});
  await assert.rejects(auth.login({email:'nobody@example.com',password:input.password}),{status:401});
  const first=await auth.login({email:input.email,password:input.password});
  assert.equal(first.expiresIn,900);
  assert.equal((await auth.me(`Bearer ${first.accessToken}`)).id,user.id);
  const second=await auth.login({email:input.email,password:input.password});
  const rotated=await auth.refresh({refreshToken:first.refreshToken});
  assert.notEqual(rotated.refreshToken,first.refreshToken);
  assert.equal(rotated.sessionExpiresAt,first.sessionExpiresAt);
  await assert.rejects(auth.refresh({refreshToken:first.refreshToken}),{status:401});
  await assert.rejects(auth.me(`Bearer ${rotated.accessToken}`),{status:401});
  assert.equal((await auth.me(`Bearer ${second.accessToken}`)).id,user.id);
  now=1000+604800-10;
  const nearEnd=await auth.refresh({refreshToken:second.refreshToken});
  assert.equal(nearEnd.expiresIn,10);
  await auth.logout({refreshToken:second.refreshToken}); // consumed token revokes too
  await auth.logout({refreshToken:second.refreshToken});
  await assert.rejects(auth.me(`Bearer ${nearEnd.accessToken}`),{status:401});
  now=1000;
  const third=await auth.login({email:input.email,password:input.password});
  now=605800;
  await assert.rejects(auth.refresh({refreshToken:third.refreshToken}),{status:401});
  await assert.rejects(auth.me(undefined),{status:401});
});
test('fallo del almacén no concede sesión',async()=>{
  const store=new MemoryStore(); store.findUser=async()=>{throw new Error('database offline');};
  const keys=generateKeyPairSync('rsa',{modulusLength:2048});
  const passwords=new Passwords();
  const auth=new Auth(store,passwords,new Tokens(keys.privateKey,keys.publicKey),await passwords.hash('dummy-not-a-user'));
  await assert.rejects(auth.login({email:'ana@example.com',password:'contraseña segura'}));
});
test('una rotación que cruza el vencimiento absoluto no emite acceso',async()=>{
  const store=new MemoryStore(),passwords=new Passwords(),keys=generateKeyPairSync('rsa',{modulusLength:2048});
  let now=1000;
  const auth=new Auth(store,passwords,new Tokens(keys.privateKey,keys.publicKey),await passwords.hash('dummy-not-a-user'),()=>now);
  await auth.register({name:'Ana',email:'time@example.com',password:'contraseña de prueba'});
  const login=await auth.login({email:'time@example.com',password:'contraseña de prueba'});
  const rotate=store.rotate.bind(store);
  store.rotate=async(...args)=>{const result=await rotate(...args);now=605800;return result;};
  await assert.rejects(auth.refresh({refreshToken:login.refreshToken}),{status:401});
});
