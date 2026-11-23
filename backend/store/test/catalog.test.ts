import { test } from "node:test";
import assert from "node:assert/strict";
import { Catalog, CatalogRepository, Product } from "../src/catalog";
const product: Product = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Teclado",
  description: "Producto ficticio",
  priceCents: 50000,
  currency: "MXN",
  stock: 0,
};
const repository: CatalogRepository = {
  list: async (limit, offset) =>
    offset === 0 ? [product].slice(0, limit) : [],
  find: async (id) => (id === product.id ? product : null),
};
test("lista paginada conserva centavos y productos sin existencias", async () => {
  const catalog = new Catalog(repository);
  assert.deepEqual(await catalog.list({}), {
    items: [product],
    limit: 20,
    offset: 0,
  });
  assert.deepEqual(await catalog.list({ limit: "1", offset: "1" }), {
    items: [],
    limit: 1,
    offset: 1,
  });
});
test("rechaza parámetros inválidos, repetidos y desconocidos", async () => {
  const catalog = new Catalog(repository);
  for (const query of [
    { limit: "0" },
    { limit: "51" },
    { offset: "-1" },
    { offset: "10001" },
    { limit: "1.5" },
    { limit: ["1", "2"] },
    { sort: "sql" },
    { limit: "NaN" },
  ])
    await assert.rejects(catalog.list(query), { status: 400 });
});
test("detalle válido, inexistente e identificador inválido", async () => {
  const catalog = new Catalog(repository);
  assert.deepEqual(await catalog.detail(product.id), product);
  await assert.rejects(catalog.detail("22222222-2222-4222-8222-222222222222"), {
    status: 404,
  });
  await assert.rejects(catalog.detail("' OR 1=1"), { status: 400 });
});
test("fallo de base nunca aparece como catálogo vacío", async () => {
  const catalog = new Catalog({
    list: async () => {
      throw new Error("SQL credential detail");
    },
    find: async () => {
      throw new Error("SQL credential detail");
    },
  });
  await assert.rejects(catalog.list({}), { status: 503 });
  await assert.rejects(catalog.detail(product.id), { status: 503 });
});
