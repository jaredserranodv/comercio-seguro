import { BuyerToken } from "./buyer-token";
import { OrdersRepository, Order, orderInput, uuid, historyPage } from "./orders-contract";
import { ConflictException, NotFoundException } from "@nestjs/common";
export class OrderService {
  constructor(
    private readonly repository: OrdersRepository,
    private readonly tokens: BuyerToken,
  ) {}
  async list(header: unknown, query: Record<string, unknown>) {
    const buyer = await this.tokens.buyer(header);
    const {limit,offset} = historyPage(query);
    return {items:await this.repository.list(buyer,limit,offset),limit,offset};
  }
  async create(
    header: unknown,
    key: unknown,
    body: unknown,
  ): Promise<{ status: number; order: Order }> {
    const buyer = await this.tokens.buyer(header),
      input = orderInput(body, key);
    const result = await this.repository.create(
      buyer,
      input.key,
      input.hash,
      input.items,
    );
    if (result.kind === "conflict")
      throw new ConflictException("La clave ya corresponde a otro pedido");
    if (result.kind === "rejected")
      throw new ConflictException({
        statusCode: 409,
        message: "No se pudo reservar",
        reason: result.reason,
      });
    return { status: result.replayed ? 200 : 201, order: result.order };
  }
  async get(header: unknown, id: string): Promise<Order> {
    const buyer = await this.tokens.buyer(header),
      order = await this.repository.get(buyer, uuid(id));
    if (!order) throw new NotFoundException("Pedido no encontrado");
    return order;
  }
  async cancel(header: unknown, id: string): Promise<Order> {
    const buyer = await this.tokens.buyer(header),
      order = await this.repository.cancel(buyer, uuid(id));
    if (!order) throw new NotFoundException("Pedido no encontrado");
    return order;
  }
}
