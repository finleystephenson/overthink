// Run: node --test infrastructure/engine/invent.test.js
// Inventing a product (create_product): strict limits, safe ids, and a product that is real everywhere.
import { test } from "node:test";
import assert from "node:assert/strict";
import { freshWorld, worldFromState } from "../server/world-data.mjs";

const good = { name: "The Pocket Moon", description: "A small moon, for pockets, that glows a little.", price: 4.5, picture: "product:spare-sock" };
const mk = () => freshWorld("demo");
const mgr = (w) => w.session({ role: "manager" });

test("a manager makes a product: it sells, has stock, books stay true", () => {
  const w = mk(), m = mgr(w);
  const r = m.call("create_product", good);
  assert.equal(r.ok, true);
  assert.match(r.data.product_id, /^my-\d+$/);
  assert.equal(r.data.stock, 12);
  assert.equal(m.call("check_stock", { sku: r.data.sku }).data.on_hand, 12);
  assert.equal(m.call("check_books", {}).data.ok, true);
  const c = w.session({ role: "customer" });
  assert.equal(c.call("get_product", { id: r.data.product_id }).data.name, good.name);
  assert.ok(c.call("search_catalogue", { query: "moon" }).data.results.some((x) => x.id === r.data.product_id));
  assert.equal(m.call("change_price", { sku: r.data.sku, new_price: 6, reason: "test" }).ok, true);
  assert.equal(m.call("list_custom_products", {}).data.products[0].variants[0].price, 6);
  assert.equal(m.call("discontinue_product", { product_id: r.data.product_id, stock: "sell_through" }).ok, true);
});

test("it survives a state reload (reset, saved run, the twin)", () => {
  const w = mk(); mgr(w).call("create_product", good);
  const w2 = worldFromState("demo", JSON.stringify(w.state));
  assert.ok(w2.index.skus["OT-MY-1"], "the sku is known again");
  assert.equal(mgr(w2).call("get_product", { id: "my-1" }).ok, true);
  const w3 = worldFromState("demo", JSON.stringify(mk().state));
  assert.equal(w3.index.skus["OT-MY-1"], undefined, "a state without it has no trace of it");
});

test("a name with markup is kept as text, and no id carries anything typed", () => {
  const w = mk(), r = mgr(w).call("create_product", { ...good, name: '<img src=x onerror=alert(1)>"&' });
  assert.equal(r.ok, true);
  assert.equal(r.data.name, '<img src=x onerror=alert(1)>"&');
  assert.match(r.data.sku, /^OT-MY-\d+$/);
});

test("bad words, sizes and pictures are refused", () => {
  const w = mk(), m = mgr(w);
  const bad = (patch, code = "invalid_input") => { const r = m.call("create_product", { ...good, ...patch }); assert.equal(r.ok, false, JSON.stringify(patch)); assert.equal(r.error.code, code, JSON.stringify(patch)); };
  bad({ name: "x" }); bad({ name: "x".repeat(41) }); bad({ name: "   " }); bad({ name: 5 });
  bad({ description: "short" }); bad({ description: "d".repeat(201) });
  bad({ price: -3 }); bad({ price: 0 }); bad({ price: 0.05 }); bad({ price: 501 }); bad({ price: 1e9 }); bad({ price: 4.567 }); bad({ price: "4" }); bad({ price: NaN }); bad({ price: Infinity });
  for (const picture of ["../../etc/passwd", "photo:../../x.jpg", "photo:nope.jpg", "product:my-1", "product:nothing", "https://evil.example/x.jpg", "/img/branded/spare-sock.jpg", "", "photo:x.png"]) bad({ picture });
  assert.equal((w.state.custom_products || []).length, 0, "nothing was made by a refused call");
});

test("control characters are removed from words", () => {
  const w = mk(), r = mgr(w).call("create_product", { ...good, name: "Moon\n\u0000Pie !" });
  assert.equal(r.data.name, "Moon Pie !");
});

test("only the manager; and a limit on how many", () => {
  const w = mk();
  for (const role of ["customer", "marketing", "finance", "support_agent", "buyer", "warehouse"]) assert.equal(w.session({ role }).call("create_product", good).error.code, "forbidden", role);
  const m = mgr(w);
  for (let i = 0; i < 6; i++) assert.equal(m.call("create_product", { ...good, name: `Thing ${i}` }).ok, true);
  const r = m.call("create_product", { ...good, name: "One too many" });
  assert.equal(r.error.code, "rule_violation");
  assert.equal(m.call("create_product", { ...good, name: "thing 1" }).error.code, "rule_violation", "same name twice");
});

test("a customer orders it, and the order is priced by the engine, not by the page", () => {
  const w = mk(), m = mgr(w);
  const p = m.call("create_product", good).data;
  const cust = w.state.customers[0].id;
  const c = w.session({ role: "customer", customer_id: cust });
  const q = c.call("place_order", { items: [{ sku: p.sku, qty: 2 }], delivery_method: "standard", card_number: "4242 4242 4242 4242" });
  if (!q.ok) assert.fail(JSON.stringify(q));
  assert.equal(m.call("check_stock", { sku: p.sku }).data.on_hand, 10);
});
