export interface Product {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  currency: "MXN";
  stock: number;
}
export interface CatalogRepository {
  list(limit: number, offset: number): Promise<Product[]>;
  find(id: string): Promise<Product | null>;
}
export class Catalog {
  constructor(private readonly repository: CatalogRepository) {}
  async list(query: Record<string, unknown>) {
    if (Object.keys(query).some((k) => !["limit", "offset"].includes(k)))
      throw new BadRequestException("Parámetros inválidos");
    const number = (
      value: unknown,
      fallback: number,
      min: number,
      max: number,
    ) => {
      if (value === undefined) return fallback;
      if (
        typeof value !== "string" ||
        !/^\d{1,5}$/.test(value) ||
        Number(value) < min ||
        Number(value) > max
      )
        throw new BadRequestException("Paginación inválida");
      return Number(value);
    };
    const limit = number(query.limit, 20, 1, 50),
      offset = number(query.offset, 0, 0, 10000);
    try {
      return {
        items: await this.repository.list(limit, offset),
        limit,
        offset,
      };
    } catch {
      throw new ServiceUnavailableException("Catálogo no disponible");
    }
  }
  async detail(id: string): Promise<Product> {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      )
    )
      throw new BadRequestException("Identificador inválido");
    let product: Product | null;
    try {
      product = await this.repository.find(id.toLowerCase());
    } catch {
      throw new ServiceUnavailableException("Catálogo no disponible");
    }
    if (!product) throw new NotFoundException("Producto no encontrado");
    return product;
  }
}
import {
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
