import { BadRequestException } from "@nestjs/common";
import { createHash } from "node:crypto";
export const denominations = [5000, 10000, 20000, 50000];
export function uuid(value: unknown): string {
  if (
    typeof value !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      value,
    )
  )
    throw new BadRequestException("Identificador inválido");
  return value.toLowerCase();
}
export type IssueInput = {
  key: string;
  hash: string;
  total: number;
  items: { valueCents: number; quantity: number }[];
};
export function issuance(body: unknown, key: unknown): IssueInput {
  const fail = (): never => {
    throw new BadRequestException("Emisión inválida");
  };
  const requestKey = uuid(key);
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !Object.hasOwn(body, "items")
  )
    return fail();
  const list = (body as any).items;
  if (!Array.isArray(list) || list.length < 1 || list.length > 4) return fail();
  const seen = new Set<number>();
  let total = 0,
    count = 0;
  const items = list
    .map((x) => {
      if (
        !x ||
        typeof x !== "object" ||
        Array.isArray(x) ||
        Object.keys(x).length !== 2 ||
        !Object.hasOwn(x, "valueCents") ||
        !Object.hasOwn(x, "quantity") ||
        !denominations.includes(x.valueCents) ||
        !Number.isInteger(x.quantity) ||
        x.quantity < 1 ||
        x.quantity > 20 ||
        seen.has(x.valueCents)
      )
        return fail();
      seen.add(x.valueCents);
      count += x.quantity;
      total += x.valueCents * x.quantity;
      return {
        valueCents: x.valueCents as number,
        quantity: x.quantity as number,
      };
    })
    .sort((a, b) => a.valueCents - b.valueCents);
  if (count > 20) return fail();
  return {
    key: requestKey,
    hash: createHash("sha256").update(JSON.stringify(items)).digest("hex"),
    items,
    total,
  };
}
export function pagination(query: Record<string, unknown>): {
  limit: number;
  offset: number;
} {
  for (const [key, value] of Object.entries(query))
    if (
      !["limit", "offset"].includes(key) ||
      typeof value !== "string" ||
      !/^\d{1,5}$/.test(value)
    )
      throw new BadRequestException("Paginación inválida");
  const limit = Number(query.limit ?? 20),
    offset = Number(query.offset ?? 0);
  if (limit < 1 || limit > 50 || offset > 10000)
    throw new BadRequestException("Paginación inválida");
  return { limit, offset };
}
