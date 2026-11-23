export interface OrderItemInput {
  productId: string;
  quantity: number;
}
export interface OrderLine extends OrderItemInput {
  name: string;
  unitPriceCents: number;
  lineTotalCents: number;
}
export interface Order {
  id: string;
  status: "RESERVED" | "CANCELLED" | "EXPIRED" | "PAYMENT_PENDING" | "PAID";
  items: OrderLine[];
  totalCents: number;
  currency: "MXN";
  createdAt: string;
  expiresAt: string;
}
export type CreateResult =
  | { kind: "success"; order: Order; replayed: boolean }
  | { kind: "rejected"; reason: string }
  | { kind: "conflict" };
export interface OrdersRepository {
  list(buyer: string, limit: number, offset: number): Promise<Omit<Order, 'items'>[]>;
  create(
    buyer: string,
    key: string,
    hash: string,
    items: OrderItemInput[],
  ): Promise<CreateResult>;
  get(buyer: string, id: string): Promise<Order | null>;
  cancel(buyer: string, id: string): Promise<Order | null>;
  expireBatch(limit?: number): Promise<number>;
}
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
export function historyPage(query: Record<string, unknown>) {
  if (Object.keys(query).some(key => !['limit','offset'].includes(key))) throw new BadRequestException('Parámetros inválidos');
  const value = (input: unknown, fallback: number, min: number, max: number) => {
    if (input === undefined) return fallback;
    if (typeof input !== 'string' || !/^\d{1,5}$/.test(input) || Number(input)<min || Number(input)>max) throw new BadRequestException('Paginación inválida');
    return Number(input);
  };
  return {limit:value(query.limit,20,1,50),offset:value(query.offset,0,0,10000)};
}
export function orderInput(
  body: unknown,
  key: unknown,
): { key: string; hash: string; items: OrderItemInput[] } {
  const requestKey = uuid(key);
  const fail = () => {
    throw new BadRequestException("Pedido inválido");
  };
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !Object.hasOwn(body, "items")
  )
    return fail();
  const input = (body as { items: unknown }).items;
  if (!Array.isArray(input) || input.length < 1 || input.length > 20)
    return fail();
  const seen = new Set<string>();
  const items: OrderItemInput[] = input
    .map((item) => {
      if (
        !item ||
        typeof item !== "object" ||
        Array.isArray(item) ||
        Object.keys(item).length !== 2 ||
        !Object.hasOwn(item, "productId") ||
        !Object.hasOwn(item, "quantity")
      )
        return fail();
      const productId = uuid(item.productId),
        quantity = item.quantity;
      if (
        seen.has(productId) ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 10
      )
        return fail();
      seen.add(productId);
      return { productId, quantity };
    })
    .sort((a, b) => a.productId.localeCompare(b.productId));
  return {
    key: requestKey,
    items,
    hash: createHash("sha256").update(JSON.stringify(items)).digest("hex"),
  };
}
import { BadRequestException } from "@nestjs/common";
import { createHash } from "node:crypto";
