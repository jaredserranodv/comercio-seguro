import { Pool, PoolConnection, RowDataPacket } from "mysql2/promise";
import { ConflictException, ServiceUnavailableException } from "@nestjs/common";
import { Store, User, Session, Rotation } from "./store";

export class MysqlStore implements Store {
  constructor(private readonly pool: Pool) {}
  private async safe<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      throw new ServiceUnavailableException("Almacenamiento no disponible");
    }
  }
  private async transaction<T>(
    fn: (db: PoolConnection) => Promise<T>,
  ): Promise<T> {
    return this.safe(async () => {
      const db = await this.pool.getConnection();
      try {
        await db.beginTransaction();
        const result = await fn(db);
        await db.commit();
        return result;
      } catch (error) {
        await db.rollback();
        throw error;
      } finally {
        db.release();
      }
    });
  }
  async createUser(user: User): Promise<void> {
    return this.safe(async () => {
      try {
        await this.pool.execute(
          "INSERT INTO users(id,email,name,password_hash,role) VALUES(?,?,?,?,?)",
          [user.id, user.email, user.name, user.password_hash, "buyer"],
        );
      } catch (error) {
        if ((error as { code?: string }).code === "ER_DUP_ENTRY")
          throw new ConflictException("Cuenta ya registrada");
        throw error;
      }
    });
  }
  async findUser(email: string): Promise<User | null> {
    return this.safe(async () => {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        "SELECT * FROM users WHERE email=?",
        [email],
      );
      return (rows[0] as User) ?? null;
    });
  }
  async createSession(session: Session, hash: string): Promise<void> {
    await this.transaction(async (db) => {
      await db.execute(
        "INSERT INTO sessions(id,user_id,expires_at) VALUES(?,?,?)",
        [session.id, session.user_id, session.expires_at],
      );
      await db.execute(
        "INSERT INTO refresh_tokens(hash,session_id,expires_at) VALUES(?,?,?)",
        [hash, session.id, session.expires_at],
      );
    });
  }
  // Lock order is always session then token; initial lookup is outside the
  // transaction. Locking reads see the latest committed state in InnoDB.
  private async sessionId(hash: string): Promise<string | null> {
    return this.safe(async () => {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        "SELECT session_id FROM refresh_tokens WHERE hash=?",
        [hash],
      );
      return rows[0]?.session_id ?? null;
    });
  }
  async rotate(hash: string, nextHash: string, now: number): Promise<Rotation> {
    const id = await this.sessionId(hash);
    if (!id) return { ok: false };
    return this.transaction(async (db) => {
      const [sessions] = await db.execute<RowDataPacket[]>(
        "SELECT * FROM sessions WHERE id=? FOR UPDATE",
        [id],
      );
      const session = sessions[0] as Session | undefined;
      if (!session || session.revoked_at !== null || session.expires_at <= now)
        return { ok: false };
      const [tokens] = await db.execute<RowDataPacket[]>(
        "SELECT consumed_at FROM refresh_tokens WHERE hash=? AND session_id=? FOR UPDATE",
        [hash, id],
      );
      if (!tokens[0]) return { ok: false };
      if (tokens[0].consumed_at !== null) {
        await db.execute("UPDATE sessions SET revoked_at=? WHERE id=?", [
          now,
          id,
        ]);
        return { ok: false }; // Commit the revocation BEFORE the service sends 401.
      }
      const [users] = await db.execute<RowDataPacket[]>(
        "SELECT * FROM users WHERE id=? AND active=TRUE",
        [session.user_id],
      );
      if (!users[0]) return { ok: false };
      await db.execute("UPDATE refresh_tokens SET consumed_at=? WHERE hash=?", [
        now,
        hash,
      ]);
      await db.execute(
        "INSERT INTO refresh_tokens(hash,session_id,expires_at) VALUES(?,?,?)",
        [nextHash, id, session.expires_at],
      );
      return { ok: true, user: users[0] as User, session };
    });
  }
  async revoke(hash: string, now: number): Promise<void> {
    const id = await this.sessionId(hash);
    if (!id) return;
    await this.transaction(async (db) => {
      await db.execute("SELECT id FROM sessions WHERE id=? FOR UPDATE", [id]);
      await db.execute(
        "UPDATE sessions SET revoked_at=COALESCE(revoked_at,?) WHERE id=?",
        [now, id],
      );
    });
  }
  async active(
    user: string,
    session: string,
    now: number,
  ): Promise<User | null> {
    return this.safe(async () => {
      const [rows] = await this.pool.execute<RowDataPacket[]>(
        "SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE u.id=? AND s.id=? AND u.active=TRUE AND s.revoked_at IS NULL AND s.expires_at>?",
        [user, session, now],
      );
      return (rows[0] as User) ?? null;
    });
  }
}
