export interface User {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: "buyer";
  active: boolean;
}
export interface Session {
  id: string;
  user_id: string;
  expires_at: number;
  revoked_at: number | null;
}
export type Rotation =
  | { ok: true; user: User; session: Session }
  | { ok: false };
export interface Store {
  createUser(user: User): Promise<void>;
  findUser(email: string): Promise<User | null>;
  createSession(session: Session, hash: string): Promise<void>;
  rotate(hash: string, nextHash: string, now: number): Promise<Rotation>;
  revoke(hash: string, now: number): Promise<void>;
  active(user: string, session: string, now: number): Promise<User | null>;
}
