import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,randomUUID,verify,constants} from 'node:crypto';
import {Tickets} from '../src/tickets';
test('RSA-PSS3072 firma todos los campos y usa SHA256 salt32',()=>{
 const keys=generateKeyPairSync('rsa',{modulusLength:3072}),signer=new Tickets(keys.privateKey,keys.publicKey);
 const ticket=signer.issue(randomUUID(),5000,1700000000000);
 assert.equal(signer.verify(ticket),true);assert.equal(ticket.payload.valueCents,5000);
 assert.equal(Date.parse(ticket.payload.expiresAt)-Date.parse(ticket.payload.issuedAt),2592000000);
 assert.ok(verify('sha256',Buffer.from(JSON.stringify(ticket.payload)),{key:keys.publicKey,padding:constants.RSA_PKCS1_PSS_PADDING,saltLength:32},Buffer.from(ticket.signature,'base64url')));
 for(const field of Object.keys(ticket.payload))assert.equal(signer.verify({...ticket,payload:{...ticket.payload,[field]:'altered'}}),false);
 assert.equal(signer.verify({...ticket,payload:{...ticket.payload,extra:true}}),false);
 assert.equal(signer.verify({...ticket,signature:ticket.signature.slice(1)}),false);
 const other=generateKeyPairSync('rsa',{modulusLength:3072});assert.equal(new Tickets(other.privateKey,other.publicKey).verify(ticket),false);
});
