import { KeyObject } from "node:crypto";
import { UnauthorizedException } from "@nestjs/common";
import { uuid } from "./orders-contract";
export class BuyerToken {
  constructor(private readonly publicKey: KeyObject) {}
  async buyer(header: unknown): Promise<string> {
    try {
      if (
        typeof header !== "string" ||
        !header.startsWith("Bearer ") ||
        header.length > 4096
      )
        throw new Error();
      const { jwtVerify } = await import("jose");
      const { payload, protectedHeader } = await jwtVerify(
        header.slice(7),
        this.publicKey,
        {
          algorithms: ["RS256"],
          issuer: "comercio-identity",
          audience: "comercio-api",
          requiredClaims: ["sub", "sid", "role", "iat", "exp", "jti"],
        },
      );
      if (
        protectedHeader.jku ||
        protectedHeader.jwk ||
        protectedHeader.x5u ||
        payload.role !== "buyer" ||
        typeof payload.iat !== "number" ||
        typeof payload.exp !== "number" ||
        payload.iat > Math.floor(Date.now() / 1000) ||
        payload.exp > payload.iat + 900 ||
        typeof payload.jti !== "string" ||
        !payload.jti
      )
        throw new Error();
      uuid(payload.sid);
      return uuid(payload.sub);
    } catch {
      throw new UnauthorizedException("Sesión inválida");
    }
  }
}
