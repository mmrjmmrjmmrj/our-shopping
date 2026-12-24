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
