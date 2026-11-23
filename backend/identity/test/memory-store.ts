// Test double for service orchestration only. Does not prove SQL isolation.
import { ConflictException } from '@nestjs/common';
import { Store,User,Session,Rotation } from '../src/store';
export class MemoryStore implements Store {
  users:User[]=[]; sessions:Session[]=[];
  tokens=new Map<string,{session:string,used:boolean}>();
  async createUser(u:User) { if(this.users.some(x=>x.email===u.email)) throw new ConflictException(); this.users.push(u); }
  async findUser(email:string) { return this.users.find(x=>x.email===email)??null; }
  async createSession(s:Session,h:string) { this.sessions.push(s);this.tokens.set(h,{session:s.id,used:false}); }
  async rotate(h:string,next:string,now:number):Promise<Rotation> {
    const t=this.tokens.get(h),s=this.sessions.find(x=>x.id===t?.session);
    if(!t||!s||s.revoked_at!==null||s.expires_at<=now) return {ok:false};
    if(t.used) { s.revoked_at=now;return {ok:false}; }
    const u=this.users.find(x=>x.id===s.user_id);
    if(!u?.active) return {ok:false};
    t.used=true;this.tokens.set(next,{session:s.id,used:false});
    return {ok:true,user:u,session:s};
  }
  async revoke(h:string,now:number) { const t=this.tokens.get(h),s=this.sessions.find(x=>x.id===t?.session);if(s)s.revoked_at=now; }
  async active(u:string,s:string,now:number) { return this.sessions.some(x=>x.id===s&&x.user_id===u&&x.revoked_at===null&&x.expires_at>now)?this.users.find(x=>x.id===u&&x.active)??null:null; }
}
