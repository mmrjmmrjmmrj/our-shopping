export const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const sum = (rows) =>
  round(rows.reduce((s, x) => s + x.quantity * (x.unit_price ?? 0), 0));
export const cash = (total, reserve) =>
  Math.ceil(round(total * (1 + reserve / 100)) / 50) * 50;
export const norm = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");
export const matches = (a, b) =>
  norm(a.name) === norm(b.name) && +a.quantity >= +b.quantity;
export function parse(text) {
  let items = [],
    date,
    total;
  for (let line of text.split("\n")) {
    let d = line.match(/\b(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
    if (d) {
      date = [
        d[3].padStart(4, "20"),
        d[2].padStart(2, "0"),
        d[1].padStart(2, "0"),
      ].join("-");
      continue;
    }
    let m = line
      .trim()
      .replace(/,/g, ".")
      .match(
        /^(.+?)\s+(?:(\d+(?:\.\d+)?)\s*[xX*×]\s*)?(\d+\.\d{1,2})(?:\s+\d+\.\d{2})?\s*₪?$/,
      );
    if (!m) continue;
    if (/סה.?כ|סך הכל|לתשלום|total/i.test(m[1])) total = +m[3];
    else items.push({ name: m[1], quantity: +(m[2] || 1), unit_price: +m[3] });
  }
  return { items, date, total };
}

export function listEntries(text, products) {
  const catalog = products.filter((p) => !p.archived);
  const grouped = new Map();
  for (let line of text.split(/[,;،\n]+/)) {
    line = line.trim().replace(/^[-•]\s+/, "");
    if (!line) continue;
    const qty = catalog.some(
      (p) => norm(p.name) === norm(line) || p.barcode === line,
    )
      ? null
      : line.match(/^(\d+(?:\.\d+)?)\s*(?:[x×*]\s*|\s+)(.+)$/i) ||
        line
          .match(/^(.+?)(?:\s*[x×*]\s*|\s+)(\d+(?:\.\d+)?)$/i)
          ?.map((v, i, a) => (i ? a[3 - i] : v));
    const name = qty ? qty[2].trim() : line;
    const quantity = qty ? +qty[1] : 1;
    const key = norm(name);
    const product =
      catalog.find((p) => norm(p.name) === key) ||
      catalog.find(
        (p) => norm([p.name, p.brand].join(" ")) === key || p.barcode === key,
      );
    const token = product ? product.id : "new:" + key;
    const previous = grouped.get(token);
    const suggestions = product
      ? []
      : catalog
          .filter((p) => norm([p.name, p.brand].join(" ")).includes(key))
          .slice(0, 4);
    grouped.set(token, {
      name: product?.name || name,
      product,
      suggestions,
      quantity: round((previous?.quantity || 0) + quantity),
    });
  }
  return [...grouped.values()];
}

// Three calendar months ending today, clamped to the target month's last day.
export function projectedCart({ cart, history, products, ready }, day) {
  if (ready) return cart;
  const [y, m, d] = day.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 4, 1));
  start.setUTCDate(Math.min(d, new Date(Date.UTC(y, m - 3, 0)).getUTCDate()));
  const since = start.toISOString().slice(0, 10);
  const totals = new Map();
  for (const order of history) {
    const date = new Date(order.purchased_at).toLocaleDateString("sv-SE", {
      timeZone: "Asia/Jerusalem",
    });
    if (date < since || date > day) continue;
    for (const row of order.items || []) {
      if (
        !row.product_id ||
        !Number.isFinite(row.unit_price) ||
        row.unit_price < 0 ||
        !(row.quantity > 0)
      )
        continue;
      const t = totals.get(row.product_id) || { cost: 0, count: 0 };
      t.cost += row.unit_price * row.quantity;
      t.count += Number(row.quantity);
      totals.set(row.product_id, t);
    }
  }
  return cart.map((row) => {
    const product = products.find((p) => p.id === row.product_id);
    const t = totals.get(row.product_id);
    const manual = row.unit_price != null && row.unit_price !== product?.price;
    const estimate =
      t && !manual
        ? round(t.cost / t.count)
        : (row.unit_price ?? product?.price);
    return { ...row, estimate: estimate ?? null };
  });
}

export function speechList(text, products = []) {
  const nums = {
    אחד: 1,
    אחת: 1,
    שתיים: 2,
    שניים: 2,
    שתי: 2,
    שני: 2,
    שלוש: 3,
    שלושה: 3,
    ארבע: 4,
    ארבעה: 4,
    חמש: 5,
    חמישה: 5,
    שש: 6,
    שישה: 6,
    שבע: 7,
    שבעה: 7,
    שמונה: 8,
    תשע: 9,
    תשעה: 9,
    עשר: 10,
    עשרה: 10,
  };
  const names = products
    .filter((p) => !p.archived)
    .map((p) => norm(p.name))
    .sort((a, b) => b.length - a.length);
  const out = [];
  for (let part of text
    .replace(/פסיק|שורה חדשה|[،,;\n]/g, ",")
    .replace(/\s+ו(?=\S{2,})/g, ",")
    .split(",")) {
    let words = norm(part.replace(/[.?!]+$/, ""))
      .split(" ")
      .filter(Boolean);
    while (words.length) {
      let q =
        nums[words[0]] || (/^\d+$/.test(words[0]) ? Number(words[0]) : null);
      if (q) words.shift();
      if (
        q &&
        words.length > 1 &&
        ["שקיות", "יחידות", "חבילות", "בקבוקי", "בקבוקים", "קרטוני"].includes(
          words[0],
        )
      )
        words.shift();
      const rest = words.join(" ");
      const found = names.find((n) => rest === n || rest.startsWith(n + " "));
      let end = found
        ? found.split(" ").length
        : words.findIndex((w, i) => i > 0 && (nums[w] || /^\d+$/.test(w)));
      if (end < 1) end = words.length;
      const name = words.splice(0, end).join(" ");
      if (name) out.push((q ? q + " " : "") + name);
    }
  }
  return out.join("\n");
}
export function storePrices(history) {
  const map = new Map();
  for (const h of [...history].sort((a, b) =>
    b.purchased_at.localeCompare(a.purchased_at),
  )) {
    if (!h.store?.trim()) continue;
    for (const x of h.items || []) {
      if (!x.product_id || x.unit_price == null) continue;
      if (!map.has(x.product_id)) map.set(x.product_id, new Map());
      const shops = map.get(x.product_id);
      if (!shops.has(norm(h.store)))
        shops.set(norm(h.store), {
          store: h.store,
          date: h.purchased_at,
          price: x.unit_price,
          name: x.name,
        });
    }
  }
  return [...map.values()].map((s) =>
    [...s.values()].sort((a, b) => a.price - b.price),
  );
}
export function frequent(data, now) {
  const dates = new Map();
  for (const h of data.history)
    for (const x of h.items || []) {
      if (!x.product_id) continue;
      if (!dates.has(x.product_id)) dates.set(x.product_id, new Set());
      dates.get(x.product_id).add(h.purchased_at.slice(0, 10));
    }
  return data.products.filter((p) => {
    const days = [...(dates.get(p.id) || [])].sort();
    if (
      p.archived ||
      days.length < 2 ||
      data.cart.some((c) => c.product_id === p.id)
    )
      return false;
    const last = Date.parse(days.at(-1));
    return (
      now - last >= (0.8 * (last - Date.parse(days[0]))) / (days.length - 1)
    );
  });
}
