import { Store, User, Session } from "./store";
import { Passwords } from "./passwords";
import { Tokens } from "./tokens";
import { validate } from "./validation";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { UnauthorizedException } from "@nestjs/common";
export const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const publicUser = (u: User) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
});
export class Auth {
  constructor(
    private readonly store: Store,
    private readonly passwords: Passwords,
    private readonly tokens: Tokens,
    private readonly dummyHash: string,
    private readonly now: () => number = () => Math.floor(Date.now() / 1000),
  ) {}
  async register(body: unknown) {
    const data = validate("register", body);
    const user: User = {
      id: randomUUID(),
      email: data.email,
      name: data.name,
      password_hash: await this.passwords.hash(data.password),
      role: "buyer",
      active: true,
    };
    await this.store.createUser(user);
    return publicUser(user);
  }
  async login(body: unknown) {
    const data = validate("login", body),
      user = await this.store.findUser(data.email);
    const matches = await this.passwords.verify(
      user?.password_hash ?? this.dummyHash,
      data.password,
    );
    if (!user?.active || !matches)
      throw new UnauthorizedException("Credenciales inválidas");
    const now = this.now(),
      refreshToken = randomBytes(32).toString("base64url");
    const session: Session = {
      id: randomUUID(),
      user_id: user.id,
      expires_at: now + 604800,
      revoked_at: null,
    };
    const response = await this.response(user, session, refreshToken, now);
    await this.store.createSession(session, tokenHash(refreshToken));
    return response;
  }
  async refresh(body: unknown) {
    const { refreshToken } = validate("refresh", body),
      next = randomBytes(32).toString("base64url"),
      now = this.now();
    const result = await this.store.rotate(
      tokenHash(refreshToken),
      tokenHash(next),
      now,
    );
    if (!result.ok) throw new UnauthorizedException("Sesión inválida");
    const issuedAt = this.now();
    if (result.session.expires_at <= issuedAt) {
      await this.store.revoke(tokenHash(next), issuedAt);
      throw new UnauthorizedException("Sesión inválida");
    }
    return this.response(result.user, result.session, next, issuedAt);
  }
  async logout(body: unknown) {
    const { refreshToken } = validate("logout", body);
    await this.store.revoke(tokenHash(refreshToken), this.now());
  }
  async me(header: string | undefined) {
    if (!header?.startsWith("Bearer ") || header.length > 4096)
      throw new UnauthorizedException("Sesión inválida");
    let claims: Record<string, unknown>;
    try {
      claims = await this.tokens.verify(header.slice(7), this.now());
    } catch {
      throw new UnauthorizedException("Sesión inválida");
    }
    const user = await this.store.active(
      claims.sub as string,
      claims.sid as string,
      this.now(),
    );
    if (!user) throw new UnauthorizedException("Sesión inválida");
    return publicUser(user);
  }
  async reauthenticate(header: string | undefined, password: string) {
    const profile = await this.me(header);
    const user = await this.store.findUser(profile.email);
    const valid = await this.passwords.verify(user?.password_hash ?? this.dummyHash, password);
    if (!user?.active || user.id !== profile.id || !valid)
      throw new UnauthorizedException("Credenciales inv�lidas");
    return profile;
  }
  private async response(
    user: User,
    session: Session,
    refreshToken: string,
    now: number,
  ) {
    return {
      accessToken: await this.tokens.issue(
        user.id,
        session.id,
        now,
        session.expires_at,
      ),
      refreshToken,
      tokenType: "Bearer",
      expiresIn: Math.min(900, session.expires_at - now),
      sessionExpiresAt: new Date(session.expires_at * 1000).toISOString(),
    };
  }
}
