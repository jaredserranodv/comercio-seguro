import { KeyObject, randomUUID } from "node:crypto";
export class Tokens {
  constructor(
    private readonly privateKey: KeyObject,
    private readonly publicKey: KeyObject,
  ) {}
  async issue(
    user: string,
    session: string,
    now: number,
    expires: number,
  ): Promise<string> {
    const { SignJWT } = await import("jose");
    return new SignJWT({ sid: session, role: "buyer" })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setSubject(user)
      .setJti(randomUUID())
      .setIssuer("comercio-identity")
      .setAudience("comercio-api")
      .setIssuedAt(now)
      .setExpirationTime(Math.min(now + 900, expires))
      .sign(this.privateKey);
  }
  async verify(token: string, now: number): Promise<Record<string, unknown>> {
    const { jwtVerify } = await import("jose");
    const { payload, protectedHeader } = await jwtVerify(
      token,
      this.publicKey,
      {
        algorithms: ["RS256"],
        issuer: "comercio-identity",
        audience: "comercio-api",
        currentDate: new Date(now * 1000),
        requiredClaims: [
          "sub",
          "sid",
          "role",
          "iss",
          "aud",
          "iat",
          "exp",
          "jti",
        ],
      },
    );
    if (
      protectedHeader.jku ||
      protectedHeader.jwk ||
      protectedHeader.x5u ||
      typeof payload.sub !== "string" ||
      !payload.sub ||
      typeof payload.sid !== "string" ||
      !payload.sid ||
      payload.role !== "buyer" ||
      typeof payload.iat !== "number" ||
      payload.iat > now ||
      typeof payload.exp !== "number" ||
      payload.exp > payload.iat + 900 ||
      typeof payload.jti !== "string" ||
      !payload.jti
    )
      throw new Error("Token inválido");
    return payload;
  }
}
