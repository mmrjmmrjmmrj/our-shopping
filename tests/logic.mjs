import assert from "node:assert/strict";
import { sum, cash, matches, parse } from "../logic.js";
assert.equal(
  sum([
    { quantity: 3, unit_price: 3.4 },
    { quantity: 1, unit_price: null },
  ]),
  10.2,
);
assert.equal(cash(100, 10), 150);
assert.equal(cash(100, 0), 100);
assert.equal(cash(50.01, 0), 100);
assert.equal(
  matches({ name: " חלב", quantity: 1 }, { name: "חלב", quantity: 2 }),
  false,
);
assert.deepEqual(parse('01/02/2026\nחלב 2 x 6.50 13.00\nסה"כ 13.00'), {
  date: "2026-02-01",
  items: [{ name: "חלב", quantity: 2, unit_price: 6.5 }],
  total: 13,
});
import { listEntries } from "../logic.js";
const sample = [{ id: "1", name: "חלב", brand: "א", barcode: "123" }];
assert.deepEqual(
  listEntries("2 חלב, חלב א\n123; לחם × 2", sample).map((x) => [
    x.name,
    x.quantity,
  ]),
  [
    ["חלב", 4],
    ["לחם", 2],
  ],
);
assert.equal(listEntries("חל", sample)[0].suggestions[0].id, "1");
import { projectedCart } from "../logic.js";
const trip = {
  cart: [
    { product_id: "a", unit_price: 8 },
    { product_id: "b", unit_price: null },
  ],
  products: [{ id: "a", price: 8 }],
  history: [
    ["2026-02-27", 50, 10],
    ["2026-02-28", 4, 3],
    ["2026-05-30", 8, 1],
    ["2026-06-01", 70, 2],
  ].map(([purchased_at, unit_price, quantity]) => ({
    purchased_at,
    items: [{ product_id: "a", unit_price, quantity }],
  })),
};
assert.deepEqual(
  projectedCart(trip, "2026-05-31").map((x) => x.estimate),
  [5, null],
);
trip.cart[0].unit_price = 9;
assert.equal(projectedCart(trip, "2026-05-31")[0].estimate, 9);
import { speechList, frequent, storePrices } from "../logic.js";
assert.equal(listEntries("חלב 2", sample)[0].quantity, 2);
assert.equal(
  speechList("שתי שקיות חלב, שלושה קוטג׳, לחם, ביצים ומלפפונים", sample),
  "2 חלב\n3 קוטג׳\nלחם\nביצים\nמלפפונים",
);
const history = [
  ["2026-02-01", "א", 4],
  ["2026-02-08", "א", 9],
  ["2026-02-15", "ב", 6],
].map(([purchased_at, store, unit_price]) => ({
  purchased_at,
  store,
  items: [{ product_id: "1", unit_price }],
}));
assert.equal(
  frequent({ history, cart: [], products: sample }, Date.parse("2026-02-23"))
    .length,
  1,
);
assert.equal(storePrices(history)[0][0].store, "ב");
assert.equal(
  projectedCart(
    {
      products: [{ id: "a", price: 8 }],
      cart: [{ product_id: "a", unit_price: null }],
      history: [],
    },
    "2026-02-01",
  )[0].estimate,
  8,
);
