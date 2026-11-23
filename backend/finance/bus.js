'use strict';
const fs=require('node:fs');const crypto=require('node:crypto');
// Every monetary handler runs in one MySQL transaction with its inbox and outbox.
module.exports=function createBus({pool,service,codec,handler,amqpUrl=process.env.AMQP_URL,url=amqpUrl,caFile=process.env.AMQP_CA_FILE,onError=()=>{}}){
  let running=false,connection,consumer,publisher,retryTimer,pollTimer,publishing=false,connecting=false;
  const pending=new Map();
  function report(error){try{onError(error);}catch{}}
  function reconnect(){if(running&&!retryTimer)retryTimer=setTimeout(()=>{retryTimer=null;void connect();},2000);}
  async function consume(raw,ch){
    if(!raw)return;
    let message;
    try{if(raw.content.length>128*1024)throw new Error('Oversize finance message');message=codec.open(raw.content.toString('utf8'));}catch(error){report(error);ch.reject(raw,false);return;}
    let db;
    try{
      db=await pool.getConnection();await db.beginTransaction();
      let fresh=true;
      try{await db.query('INSERT INTO finance_inbox (id) VALUES (?)',[message.header.id]);}catch(error){if(error.code==='ER_DUP_ENTRY')fresh=false;else throw error;}
      if(fresh&&message.header.type!=='Reply')await handler(db,message);
      await db.commit();
      // Resolve after the durable receipt commits, even for a duplicate delivery.
      if(message.header.type==='Reply'){
        const waiter=pending.get(message.header.correlationId);
        if(waiter&&waiter.to===message.header.from){pending.delete(message.header.correlationId);clearTimeout(waiter.timer);waiter.resolve(message.body);}
      }
      ch.ack(raw);void publish();
    }catch(error){if(db)await db.rollback().catch(()=>{});report(error);setTimeout(()=>{try{ch.nack(raw,false,true);}catch{}},1000);}
    finally{if(db)db.release();}
  }
  async function publish(){
    if(!running||!publisher||publishing)return;publishing=true;
    const ch=publisher;
    try{
      const [rows]=await pool.query('SELECT id,envelope,to_service FROM finance_outbox WHERE published_at IS NULL ORDER BY created_at,id LIMIT 100');
      for(const row of rows){
        if(!running||publisher!==ch)break;
        const serialized=typeof row.envelope==='string'?row.envelope:JSON.stringify(row.envelope);
        // Confirm before marking published. A crash between these steps redelivers
        // the same id, which the transactional inbox makes harmless.
        await new Promise((resolve,reject)=>ch.publish('finance',row.to_service,Buffer.from(serialized),{persistent:true,contentType:'application/json',messageId:row.id,mandatory:true},error=>error?reject(error):resolve()));
        if(publisher!==ch)throw new Error('Finance publication was returned or connection closed');
        await pool.query('UPDATE finance_outbox SET published_at=CURRENT_TIMESTAMP(3) WHERE id=? AND published_at IS NULL',[row.id]);
      }
    }catch(error){report(error);if(connection)await connection.close().catch(()=>{});}
    finally{publishing=false;}
  }
  async function connect(){
    if(!running||connecting||connection)return;connecting=true;
    let conn;
    try{
      const options={rejectUnauthorized:true};if(caFile)options.ca=[fs.readFileSync(caFile)];
      conn=await require('amqplib').connect(url,options);
      if(!running){await conn.close();return;}
      connection=conn;
      conn.on('error',report);conn.on('close',()=>{if(connection===conn){connection=null;consumer=null;publisher=null;}reconnect();});
      const ch=await conn.createChannel(),pub=await conn.createConfirmChannel();
      ch.on('error',report);pub.on('error',report);
      ch.on('close',()=>{if(connection===conn)void conn.close().catch(()=>{});});
      pub.on('close',()=>{if(connection===conn)void conn.close().catch(()=>{});});
      // Topology is provisioned centrally with least-privilege broker accounts.
      // A mandatory return invalidates the publisher before the confirm can mark it.
      pub.on('return',()=>{publisher=null;void conn.close().catch(()=>{});});
      consumer=ch;publisher=pub;await ch.prefetch(1);
      await ch.consume('finance.'+service,raw=>void consume(raw,ch),{noAck:false});
      void publish();
    }catch(error){report(error);if(conn)await conn.close().catch(()=>{});if(connection===conn)connection=null;publisher=null;consumer=null;reconnect();}
    finally{connecting=false;}
  }
  return {
    async start(){if(!url||!url.startsWith('amqps://'))throw new Error('AMQP_URL must use amqps://');if(codec.service!==service)throw new Error('Codec service mismatch');if(running)return;running=true;pollTimer=setInterval(()=>void publish(),500);void connect();},
    async stop(){running=false;clearTimeout(retryTimer);clearInterval(pollTimer);for(const waiter of pending.values()){clearTimeout(waiter.timer);waiter.reject(new Error('Finance bus stopped'));}pending.clear();if(connection)await connection.close().catch(()=>{});connection=null;publisher=null;consumer=null;},
    async request(to,type,body,timeoutMs=4000){
      if(!running)throw new Error('Finance bus not started');
      if(service!=='identity'||to!=='store'||type!=='OrderLookup')throw new Error('RPC is restricted to read-only OrderLookup');
      const correlationId=crypto.randomUUID();
      return new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>{pending.delete(correlationId);reject(new Error('Finance request timed out'));},timeoutMs);
        pending.set(correlationId,{to,resolve,reject,timer});
        // Persist request before publication; late replies are consumed safely.
        require('./index').enqueue(pool,codec,to,type,body,correlationId).then(()=>void publish()).catch(error=>{pending.delete(correlationId);clearTimeout(timer);reject(error);});
      });
    }
  };
};
