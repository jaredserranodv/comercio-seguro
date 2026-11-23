import * as argon2 from "argon2";
import { ServiceUnavailableException } from "@nestjs/common";

export class Passwords {
  private running = 0;
  private async bounded<T>(work: () => Promise<T>): Promise<T> {
    if (this.running >= 2)
      throw new ServiceUnavailableException("Servicio ocupado");
    this.running++;
    try {
      return await work();
    } finally {
      this.running--;
    }
  }
  hash(password: string): Promise<string> {
    return this.bounded(() =>
      argon2.hash(password, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 1,
      }),
    );
  }
  verify(hash: string, password: string): Promise<boolean> {
    return this.bounded(() => argon2.verify(hash, password));
  }
}
