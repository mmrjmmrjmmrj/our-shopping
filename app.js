import { createClient } from "./client.js";
import icons from "./icons.js";
import { projectedCart, listEntries, sum, cash, norm, matches, parse, round } from "./logic.js";
const api = createClient(
  "https://hyablqkuhyypscimpnbe.supabase.co",
  "sb_publishable_lQ1uv2uyK15JTXLg_7FgjA_Ns00TX70",
  {
    auth: {
      storage: sessionStorage,
      storageKey: "our-family",
      detectSessionInUrl: false,
    },
    global: { fetch: (url, opt) => fetch(url, { ...opt, cache: "no-store" }) },
  },
);
const $ = (s) => document.querySelector(s),
  main = $("main"),
  dialog = $("dialog"),
  header = $("header"),
  nav = $("nav");
const esc = (v) =>
  String(v ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const id = () => crypto.randomUUID(),
  today = () => new Date().toLocaleDateString("sv-SE"),
  money = (n) =>
    n == null
      ? "ללא מחיר"
      : new Intl.NumberFormat("he-IL", {
          style: "currency",
          currency: "ILS",
        }).format(n);
const btn = (action, label, cls = "", icon = "") =>
  `<button type="button" data-do="${action}" class="${cls}">${icons[icon] || ""}${label}</button>`;
const field = (name, label, value = "", type = "text", extra = "") =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const number = (key, label, val, req = false) =>
  field(
    key,
    label,
    val,
    "number",
    `step="0.01" min="${key === "quantity" ? 0.01 : 0}" ${req ? "required" : ""}`,
  );
const titles = [
  "בית",
  "קנייה חדשה",
  "חוסרים שבועיים",
  "תקציב ומזומן",
  "מאגר מוצרים",
  "צילום קבלות",
  "היסטוריה והוצאות",
  "הגדרות",
];
const symbols = [
  "house",
  "shopping-cart",
  "bell",
  "wallet",
  "packages",
  "scan-line",
  "chart-column",
  "settings",
];
let dirty = false,
  data,
  page = 0,
  busy = false,
  search = "",
  timer,
  reading = false,
  version,
  saveForm,
  session,
  receipt = [],
  ocrText = "",
  reserve = +(localStorage.reserve || 10),
  prefs = JSON.parse(localStorage.shoppingStyle || "{}");
function note(t) {
  (dialog.open ? dialog : document.body).append($("output"));
  clearTimeout(timer);
  $("output").textContent = t;
  timer = setTimeout(() => ($("output").textContent = ""), 5500);
}
function connection(ok) {
  $("aside").textContent = ok
    ? ""
    : "אין חיבור לשרת • השמירה מושהית. השאירו את המסך פתוח ונסו שוב.";
}
function brand() {
  document.documentElement.style.setProperty(
    "--green",
    prefs.color || "#07594e",
  );
  document.title = prefs.title || "הקניות שלנו";
  header.innerHTML =
    `<img src="${prefs.icon?.startsWith("data:image/jpeg;base64,") ? esc(prefs.icon) : "basket.svg"}" alt=""><b>${esc(document.title)}</b>` +
    (data ? btn("7", "<span>הגדרות</span>", "plain", "settings") : "");
}
function login() {
  brand();
  main.innerHTML = `<section class="welcome"><img src="basket.svg" alt=""><h1>ברוכים הבאים</h1><p>רשימה אחת לכל המשפחה</p></section>
 <form class="panel">${field("email", "דוא״ל משפחתי", "", "email", 'required autocomplete="email"')}${field("password", "סיסמה", "", "password", 'required minlength="8" autocomplete="current-password"')}
 <button class="primary">כניסה</button>${btn("register", "הרשמה ראשונה", "wide")}
 <small>הגישה מוגבלת לשתי הכתובות המשפחתיות. בהרשמה יש לאשר את הקישור בדוא״ל ואז לחזור לכאן לכניסה.</small></form>`;
  $("form").onsubmit = (e) => {
    e.preventDefault();
    auth(false);
  };
}
async function auth(register) {
  if (busy || !$("form").reportValidity()) return;
  busy = true;
  try {
    const creds = Object.fromEntries(new FormData($("form")));
    const { data: r, error } = register
      ? await api.auth.signUp({
          ...creds,
          options: { emailRedirectTo: location.href.split("#")[0] },
        })
      : await api.auth.signInWithPassword(creds);
    if (error)
      return note(
        error.status === 429
          ? "יותר מדי ניסיונות. נסו שוב מאוחר יותר"
          : "הפעולה נכשלה. בדקו כתובת מורשית, סיסמה ואימות דוא״ל",
      );
    if (!r.session) return note("בדקו את הדוא״ל לאישור ההרשמה");
    session = r.session;
  } finally {
    busy = false;
  }
  await refresh();
}
async function refresh() {
  if (!session || reading || busy || dialog.open || document.hidden) return;
  reading = true;
  try {
    if (data) {
      const result = await api.from("trip").select("revision").single();
      if (!result.error && result.data.revision === data.revision) {
        connection(true);
        return;
      }
    }
    const { data: d, error } = await api.rpc("shop_read");
    if (error) {
      if (error.code === "PGRST301" || error.code === "42501") return logout();
      connection(false);
      return;
    }
    if (!d) return logout();
    connection(true);
    if (!dialog.open && !busy && data?.revision !== d.revision) {
      data = d;
      render();
    }
  } finally {
    reading = false;
  }
}
function logout() {
  sessionStorage.removeItem("our-family");
  sessionStorage.removeItem("our-family-user");
  location.replace(location.pathname);
}
async function write(changes, onSaved) {
  if (busy) return;
  if (!navigator.onLine) {
    connection(false);
    return note("אין חיבור. השאירו את הטופס פתוח ונסו שוב בחיבור לרשת");
  }
  busy = true;
  try {
    let { error } = await api.rpc("shop_write", {
      ver: dialog.open ? version : data.revision,
      changes,
    });
    if (error) {
      if (error.message === "stale") {
        note("הרשימה השתנתה במכשיר אחר. סגרו ופתחו מחדש כדי לעדכן");
        return;
      }
      note(
        error.code === "23505"
          ? "הקבלה או הברקוד כבר קיימים"
          : "השמירה לא אומתה. בדקו חיבור ורעננו לפני ניסיון נוסף",
      );
      return;
    }
    document.body.append($("output"));
    dialog.close();
    dirty = false;
    onSaved?.();
    if (page === 1 && changes.cart && !changes.purchase) search = "";
    if (changes.purchase && page === 5) {
      ocrText = "";
      go(6);
    }
    note("נשמר בהצלחה");
  } finally {
    busy = false;
    await refresh();
  }
}
function modal(title, body, fn, label = "שמירה") {
  document.body.append($("output"));
  version = data.revision;
  saveForm = fn;
  dialog.innerHTML = `<form><h2>${title}</h2>${body}<footer>${btn("close", "סגירה")}${fn ? `<button class="primary">${label}</button>` : ""}</footer></form>`;
  dialog.querySelector("form").onsubmit = (e) => {
    e.preventDefault();
    if (fn && !busy) fn(Object.fromEntries(new FormData(e.target)));
  };
  dialog.showModal();
}
const by = (list, key) => list.find((x) => x.id === key);
function go(n) {
  page = n;
  search = "";
  render();
  scrollTo(0, 0);
}
function render() {
  brand();
  const { products, needs, history, ready } = data;
  const cart=planned();
  const active = cart.filter((c) => !c.bought),
    done = cart.filter((c) => c.bought),
    missing = needs.filter((n) => !cart.some((c) => matches(c, n))),
    unknown = cart.filter((c) => c.estimate == null);
  const total = expected(cart),
    catalog = products.filter((p) => !p.archived);
  nav.innerHTML = [0, 1, 2, 4, 6]
    .map((n, i) =>
      btn(
        n,
        ["בית", "רשימה", "חוסרים", "מוצרים", "הוצאות"][i],
        page === n ? "current" : "",
        symbols[n],
      ),
    )
    .join("");
  let html = page
    ? `<div class="row">${btn(0, "<span>חזרה</span>", "plain", "arrow-right")}<h1>${titles[page]}</h1></div>`
    : "";
  const summary = `<section class="hero"><div>עלות משוערת${unknown.length ? " חלקית" : ""}<strong>${money(total)}</strong>${active.length} ברשימה · ${done.length} בעגלה</div><img src="basket.svg" alt=""></section>`;
  if (!page) {
    let subs = [
      "",
      ready ? "המשך הקנייה" : active.length + " ברשימה",
      needs.length + " פתוחים",
      "המלצה למשיכה",
      catalog.length + " מוצרים",
      "סריקה ואישור",
      history.length + " קניות",
    ];
    html +=
      summary +
      `<h2>מה עושים היום?</h2><div class="grid">${[1, 2, 3, 4, 5, 6].map((i) => btn(i, `<b>${titles[i]}</b><small>${subs[i]}</small>`, "tile", symbols[i])).join("")}</div>`;
  }
  if (page === 1) {
    if(cart.length) {
      html+=`<section class="trip"><b>עלות משוערת${unknown.length?" חלקית":""} · ${money(total)}</b>
        <small>${ready?"סמנו ריבוע כדי להעביר לעגלה. לחיצה נוספת תחזיר לרשימה.":estimateInfo}</small>
        ${unknown.length?`<small>ללא מחיר: ${unknown.length}</small>`:""}
        ${btn("ready",ready?"חזרה לעריכה":"הרשימה מוכנה · התחלת קנייה",ready?"wide":"primary wide")}
        ${btn("print","הדפסה או שמירה כ־PDF","wide")}</section>`;
    }
    if(!ready){
    html += `<div class="row">${btn(4, "הוספת מוצרים", "primary", "plus")}${btn(3, money(total) + (unknown.length ? " חלקי" : ""), "", "wallet")}</div>`;
    html += `<input type="search" aria-label="חיפוש מוצר" placeholder="חיפוש מוצר או הוספת מוצר חדש" value="${esc(search)}"><section id="catalog" aria-live="polite"></section>`;
    html += quickBox();
    }
    if (missing.length)
      html += `<section class="notice"><b>חסרים ברשימה (${missing.length})</b>${missing.map(needRow).join("")}</section>`;
    if (cart.length)
      html += `<progress max="${cart.length}" value="${done.length}"></progress><small>${done.length} מתוך ${cart.length} בעגלה</small>`;
    for (let cat of new Set(active.map((x) => x.category)))
      html +=
        `<h3>${esc(cat || "כללי")}</h3>` +
        active
          .filter((x) => x.category === cat)
          .map((x) => cartRow(x, ready))
          .join("");
    if (!active.length)
      html += `<p>${done.length ? "כל המוצרים בעגלה" : "הרשימה ריקה. בחרו מוצרים מהמאגר."}</p>`;
    if (done.length)
      html += `<section id="taken"><h3>בעגלה · ${done.length} · ${money(expected(done))}${done.some(x=>x.estimate==null)?" (חלקי)":""}</h3>${done.map(x=>cartRow(x,true)).join("")}</section>`;
    if(cart.length) html+=paperList(cart);
    if(ready&&!cart.length) html+=btn("ready","חזרה לעריכה","wide");
    if (done.length)
      html += btn("finish", "סיום קנייה", "primary wide", "check");
  }
  if (page === 2)
    html +=
      btn("need", "הוספת חוסר", "primary wide", "plus") +
      quickBox() +
      (needs.map(needRow).join("") || "<p>אין חוסרים פתוחים</p>");
  if (page === 3)
    html +=
      summary + `<p>${estimateInfo}</p>` +
      `<section class="panel">${number("reserve", "רזרבה באחוזים", reserve, true)}<h3>משיכה מומלצת • בכפולות של 50 ₪</h3><strong id="cash">${money(cash(total, reserve))}</strong></section>` +
      (unknown.length
        ? "<h3>לא נכללו בחישוב</h3>" +
          unknown.map((x) => cartRow(x, false)).join("")
        : "") +
      btn(1, "לרשימת הקניות", "wide");
  if (page === 4)
    html += `<div class="row">${btn("product", "מוצר חדש", "primary", "plus")}${btn("scan", "ברקוד", "", "camera")}</div><input type="search" placeholder="שם, מותג, קטגוריה או ברקוד" value="${esc(search)}"><div id="catalog"></div>`;
  if (page === 5)
    html += `<section class="panel">${field("photos", "צילום קבלה או בחירת כמה תמונות", "", "file", 'multiple accept="image/*"')}<small>הזיהוי מתבצע במכשיר. יש לוודא שאין שורות כפולות בין התמונות.</small><textarea placeholder="טקסט הקבלה או הקלדה ידנית">${esc(ocrText)}</textarea>${btn("review", "בדיקה ותיקון", "primary wide")}</section>`;
  if (page === 6) html += dashboard(history);
  if (page === 7)
    html +=
      btn("style", "התאמה אישית", "wide") +
      btn("backup", "הורדת גיבוי JSON", "wide") +
      "<p>להתקנה ב־Android פתחו ב־Chrome ובחרו בתפריט ״הוספה למסך הבית״.</p>" +
      btn("logout", "יציאה", "wide");
  const typing = document.activeElement?.id === "quick";
  const pos = typing && $("#quick").selectionStart;
  main.innerHTML = html;
  if ($("#quick")) {
    previewList();
    if (typing) {
      $("#quick").focus({preventScroll:true});
      $("#quick").setSelectionRange(pos,pos);
    }
  }
  if ($("#catalog")) drawCatalog();
}

function needRow(n) {
  const listed = data.cart.some((c) => matches(c, n));
  return `<article><div><b>${esc(n.name)} × ${n.quantity}</b><small>${esc(n.note)} · ${new Date(n.created_at).toLocaleDateString("he")}</small></div>${listed ? "ברשימה" : btn("include:" + n.id, "הוספה")}${page === 2 ? btn("resolve:" + n.id, "<span>הסרה</span>", "plain", "trash-2") : ""}</article>`;
}
function trashButton(item, catalog = false) {
  const action = catalog ? "archive:" : "remove:";
  const label = catalog ? "הסרה מהמאגר" : "מחיקה מהרשימה";
  return btn(action + item.id, `<span>${label} של ${esc(item.name)}</span>`, "trash", "trash-2");
}
const estimateInfo = "אומדן לפי מחיר ממוצע משוקלל בכמות ב־3 החודשים האחרונים. בהיעדר נתונים נלקח מחיר הרשימה. מחיר שהוזן ידנית מקבל עדיפות.";
const planned = () => projectedCart(data,today());
const expected = rows => sum(rows.map(x=>({...x, unit_price:x.estimate})));
function paperList(cart) {
  const unknown=cart.filter(x=>x.estimate==null).length;
  const groups=[...new Set(cart.map(x=>x.category))];
  return `<section id="paper" dir="rtl"><h1>רשימת קניות · ${new Date().toLocaleDateString("he-IL")}</h1>
    <h2>עלות משוערת${unknown?" חלקית":""} · ${money(expected(cart))}</h2>
    ${unknown?`<p>מוצרים ללא מחיר שלא נכללו בסכום: ${unknown}</p>`:""}
    <p>${estimateInfo}</p>
    <table><thead><tr><th>נלקח</th><th>מוצר</th><th>כמות</th><th>ליחידה</th><th>סה״כ</th></tr></thead>
    ${groups.map(cat=>`<tbody><tr><th colspan="5">${esc(cat||"כללי")}</th></tr>
    ${cart.filter(x=>x.category===cat).map(x=>`<tr><td><b>${x.bought?"✓":""}</b></td><td>${esc(x.name)}</td><td>${x.quantity}</td><td>${money(x.estimate)}</td><td>${x.estimate==null?"—":money(expected([x]))}</td></tr>`).join("")}</tbody>`).join("")}
    </table></section>`;
}
function cartRow(x, shop) {
  const label=x.bought?"החזרה לרשימה":"העברה לעגלה";
  const mark=`<button type="button" data-do="toggle:${x.id}" role="checkbox" aria-checked="${!!x.bought}" aria-label="${label} · ${esc(x.name)}" class="mark"><b>${x.bought?"✓":""}</b></button>`;
  const details=`<div>${esc(x.name)}<small>${x.quantity} × ${money(x.estimate)}${x.estimate!=null && x.quantity!==1?" = "+money(expected([x])):""}</small>${shop && x.unit_price!==x.estimate ? `<small>מחיר ברשימה: ${money(x.unit_price)}</small>`:""}</div>`;
  return `<article>${shop?mark:""}${btn("item:"+x.id,details,"plain grow")}${shop?"":btn("item:"+x.id,"עריכה")}${page===1&&!shop?trashButton(x):""}</article>`;
}
function drawCatalog() {
  let rows = data.products.filter(
    (p) =>
      !p.archived &&
      norm([p.name, p.brand, p.category, p.barcode].join(" ")).includes(
        norm(search),
      ),
  );
  const query = norm(search);
  if (page === 1 && !query) {
    $("#catalog").replaceChildren();
    return;
  }
  const exact = p => norm(p.name) === query || p.barcode === query;
  if (query) rows.sort((a,b) => Number(exact(b)) - Number(exact(a)));
  const create = query && !rows.some(exact)
    ? btn("newSearch", "הוספת מוצר חדש ״" + esc(search.trim()) + "״", "wide", "plus")
    : "";
  $("#catalog").innerHTML =
    rows
      .map((p) => {
        const icon =
          [
            [/חלב|גבינ/, "milk"],
            [/ירק|פיר|פרי/, "apple"],
            [/בשר|דג/, "fish"],
            [/מאפ|לחם/, "wheat"],
            [/קפוא/, "snowflake"],
            [/משק/, "coffee"],
            [/ניק/, "spray-can"],
          ].find(([r]) => r.test(p.category))?.[1] || "package";
        const q = data.cart.find((c) => c.product_id === p.id)?.quantity;
        if (page === 1) {
          const label = q ? `ברשימה: ${q} · הוספת יחידה` : "הוספה לרשימה";
          return `<article>${btn("add:" + p.id, `<div>${esc(p.name)} ${esc(p.brand)}<small>${esc(p.category)} · ${money(p.price)}</small><small>${label}</small></div>`, "plain grow", "plus")}</article>`;
        }
        return `<article>${p.photo?.startsWith("data:image/jpeg;base64,") ? `<img src="${esc(p.photo)}" alt="">` : `<i>${icons[icon]}</i>`}${btn("product:" + p.id, `<div>${esc(p.name)} ${esc(p.brand)}<small>${esc(p.category)} · ${money(p.price)} / ${esc(p.unit)}</small></div>`, "plain grow")}${btn("add:" + p.id, q ? String(q) : "<span>הוספה</span>", "", "plus")}${trashButton(p, true)}</article>`;
      })
      .join("") || "<p>אין מוצרים מתאימים</p>";
  $("#catalog").insertAdjacentHTML("afterbegin", create);

}
const drafts = {1:"",2:""};
function quickBox() {
  return `<section class="quick">
    <label for="quick">הוספת כמה מוצרים יחד</label>
    <textarea id="quick" placeholder="למשל 2 חלב, לחם, ביצים" rows="2">${esc(drafts[page])}</textarea>
    <div id="preview" aria-live="polite"></div>
  </section>`;
}
function previewList() {
  const rows = listEntries(drafts[page],data.products);
  $("#preview").innerHTML = rows.length ? `<small>הפרידו בפסיקים או בשורות. מוצרים חדשים יישמרו במאגר באישור.</small>` +
    rows.map(({name,quantity,product,suggestions},index) => {
      const open = page===2 && data.needs.some(n=>norm(n.name)===norm(name));
      const info = product ? [product.brand,product.category,money(product.price)].filter(Boolean).join(" · ") : "חדש במאגר";
      return `<div class="entry"><b>${esc(name)} × ${quantity}</b>
        <small>${esc(info)}${open?" · כבר בחוסרים, יישמר החוסר הקיים":""}</small>
        ${suggestions.map(p=>btn("pick:"+index+":"+p.id,esc(p.name)+" "+esc(p.brand))).join("")}</div>`;
    }).join("") +
    btn("batch",page===1?"אישור והוספה לקנייה":"אישור והוספה לחוסרים","primary wide") +
    (page===2 ? btn("both","אישור והוספה גם לקנייה","wide") : "") : "";
}
function chooseMatch(index,key) {
  const rows=listEntries(drafts[page],data.products);
  rows[index].name=by(data.products,key).name;
  drafts[page]=rows.map(r=>r.quantity+" × "+r.name).join("\n");
  $("#quick").value=drafts[page];
  previewList();
}
async function submitList(both) {
  const source=page, text=drafts[source];
  const rows=listEntries(text,data.products);
  if (!rows.length || rows.some(r=>!Number.isFinite(r.quantity)||r.quantity<=0))
    return note("בדקו את הכמויות ברשימה");
  const changes={products:[],cart:[],needs:[]};
  for (const row of rows) {
    const {name,quantity}=row;
    const product=row.product || {id:id(),name,category:"כללי",unit:"יחידה",price:null};
    if (!row.product) changes.products.push(product);
    const need=data.needs.find(n=>norm(n.name)===norm(name));
    if (source===2 && !need) changes.needs.push({id:id(),name,quantity,note:"",resolved:false,created_at:new Date().toISOString()});
    if (source===1 || both) {
      const item=cartItem(product,{name,quantity:both?Math.max(quantity,need?.quantity||0):quantity});
      const old=by(data.cart,item.id);
      if (old && source===1) item.quantity=round(old.quantity+quantity);
      changes.cart.push(item);
    }
  }
  if (!changes.cart.length && !changes.needs.length && !changes.products.length)
    return note("כל המוצרים כבר מופיעים בחוסרים");
  await write(changes,()=>{
    if(drafts[source]===text) drafts[source]="";
    if(both && page===source) go(1);
  });
}
function cartItem(p,n) {
  const old = data.cart.find((c) =>
    p ? c.product_id === p.id : norm(c.name) === norm(n.name),
  );
  const c = old
    ? {
        ...old,
        bought: false,
        quantity: n
          ? Math.max(old.quantity, n.quantity)
          : round(old.quantity + 1),
      }
    : {
        id: id(),
        product_id: p?.id || null,
        name: p?.name || n.name,
        category: p?.category || "כללי",
        quantity: n?.quantity || 1,
        unit_price: p?.price ?? null,
        estimate: p?.price ?? null,
        bought: false,
      };
  if(data.ready && !old) return projectedCart({...data,ready:false,cart:[c]},today())[0];
  return c;
}
function add(p, n, creating = false) {
  const c=cartItem(p,n);
  return write(creating ? {products:[p], cart:[c]} : {cart:[c]});
}
async function photo(file, old) {
  if (!file?.size) return old;
  const bitmap = await createImageBitmap(file),
    canvas = document.createElement("canvas");
  const scale = Math.min(1, 192 / Math.max(bitmap.width, bitmap.height));
  canvas.width = bitmap.width * scale;
  canvas.height = bitmap.height * scale;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.78);
}
const price = (v) => (v === "" ? null : +v);
function product(p = {}) {
  modal(
    p.id ? "עריכת מוצר" : "מוצר חדש",
    field("name", "שם", p.name, "text", "required") +
      field("category", "קטגוריה", p.category || "כללי") +
      field("brand", "מותג", p.brand) +
      field(
        "barcode",
        "ברקוד",
        p.barcode || (/^\d+$/.test(search) ? search : ""),
      ) +
      number("price", "מחיר ליחידה • ריק אם לא ידוע", p.price) +
      field("photo", "תמונה אישית", "", "file", 'accept="image/*"') +
      (p.id ? btn("archive:" + p.id, "הסרה מהמאגר", "danger") : ""),
    async (f) => {
      if (!f.name.trim()) return;
      let x = {
        ...p,
        ...f,
        id: p.id || id(),
        name: f.name.trim(),
        price: price(f.price),
        barcode: f.barcode.trim() || null,
        photo: await photo(f.photo, p.photo),
      };
      if (p.price !== x.price) x.price_date = x.price == null ? null : today();
      if (!p.id && page === 1) {
        const existing = data.products.find(y => !y.archived &&
          norm(y.name) === norm(x.name) && norm(y.brand || "") === norm(x.brand));
        return existing ? add(existing) : add(x, null, true);
      }
      await write({ products: [x] });
    },
  );
}
function item(c) {
  modal(
    "עריכת פריט",
    field("name", "שם", c.name, "text", "required") +
      field("category", "קטגוריה", c.category) +
      number("quantity", "כמות", c.quantity, true) +
      number("unit_price", "מחיר ליחידה", c.unit_price) +
      btn("remove:" + c.id, "מחיקה מהרשימה", "danger"),
    (f) =>
      write({
        cart: [
          {
            ...c,
            ...f,
            quantity: +f.quantity,
            unit_price: price(f.unit_price),
            estimate: data.ready ? c.estimate : price(f.unit_price),
          },
        ],
      }),
  );
}
function dashboard(rows) {
  const month = today().slice(0, 7),
    recent = rows.filter((r) =>
      new Date(r.purchased_at).toLocaleDateString("sv-SE").startsWith(month),
    ),
    total = recent.reduce((s, r) => s + Number(r.total), 0);
  let cats = new Map();
  for (const r of recent)
    for (const x of r.items || [])
      if (x.category && x.unit_price != null)
        cats.set(x.category, (cats.get(x.category) || 0) + sum([x]));
  return (
    `<section class="hero"><div>הוצאות החודש<strong>${money(total)}</strong>${recent.length} קניות · ממוצע ${money(recent.length ? total / recent.length : 0)}</div></section>` +
    [...cats]
      .map(
        ([k, v]) =>
          `<p>${esc(k)} · ${money(v)}<progress max="${Math.max(v, total, 1)}" value="${v}"></progress></p>`,
      )
      .join("") +
    "<details><summary>מגמות מחירים</summary>" +
    (data.products
      .filter((p) => p.prices.length)
      .map(
        (p) =>
          `<p>${esc(p.name)} · ${[...p.prices, [p.price_date, p.price]].map(([d, v]) => esc(d) + " " + money(v)).join(" ← ")}</p>`,
      )
      .join("") || "אין עדיין שינויי מחיר") +
    "</details><h2>קניות קודמות</h2>" +
    rows
      .map(
        (r) =>
          `<details><summary>${new Date(r.purchased_at).toLocaleDateString("he")} · ${esc(r.store)} · ${money(r.total)}</summary>${r.estimate != null ? "הערכה " + money(r.estimate) + " · הפרש " + money(r.total - r.estimate) : "אין אומדן מלא"}${(r.items || []).map((x) => `<p>${esc(x.name)} · ${esc(x.quantity)} × ${money(x.unit_price)}</p>`).join("")}</details>`,
      )
      .join("") +
    btn("backup", "הורדת גיבוי", "wide")
  );
}
function receiptRow(x = {}) {
  return `<fieldset>${field("name", "מוצר", x.name, "text", 'required list="names"')}<div class="row">${number("quantity", "כמות", x.quantity ?? 1, true)}${number("unit_price", "מחיר ליחידה", x.unit_price)}${btn("drop", "<span>הסרה</span>", "plain", "trash-2")}</div></fieldset>`;
}
function review(trip) {
  const parsed = parse(ocrText),
    bought = data.cart.filter((x) => x.bought);
  const rows = trip ? bought : parsed.items;
  const estimate =
    trip && bought.every((x) => x.estimate != null)
      ? sum(bought.map((x) => ({ ...x, unit_price: x.estimate })))
      : null;
  modal(
    "אימות קנייה",
    field("store", "חנות", "", "text", trip ? "" : "required") +
      field(
        "date",
        "תאריך",
        trip ? today() : parsed.date || today(),
        "date",
        "required",
      ) +
      (trip
        ? "אומדן " + money(estimate)
        : field("serial", "מספר קבלה (אם קיים)")) +
      `<datalist id="names">${data.products.map((p) => `<option value="${esc(p.name)}">`).join("")}</datalist><section id="lines">${rows.map(receiptRow).join("")}</section>` +
      (trip ? "" : btn("line", "הוספת שורה")) +
      number(
        "total",
        "סכום בפועל",
        trip
          ? rows.every((x) => x.unit_price != null)
            ? sum(rows)
            : ""
          : (parsed.total ?? (rows.length ? sum(rows) : "")),
        true,
      ) +
      "<small>האישור יעדכן מחירים במאגר למוצרים תואמים ויסגור חוסרים שנרכשו.</small>",
    (f) => {
      const products = new Map();
      const items = [...dialog.querySelectorAll("fieldset")].map((el, i) => {
        const name = el.elements.name.value.trim(),
          quantity = +el.elements.quantity.value,
          unit_price = price(el.elements.unit_price.value);
        const candidates = data.products.filter(
          (p) => !p.archived && norm(p.name) === norm(name),
        );
        const p =
          trip && name === rows[i].name
            ? by(data.products, rows[i].product_id)
            : candidates.length === 1
              ? candidates[0]
              : null;
        if (
          p &&
          unit_price != null &&
          (!p.price_date || p.price_date <= f.date)
        )
          products.set(p.id, { ...p, price: unit_price, price_date: f.date });
        return {
          name,
          quantity,
          unit_price,
          category: p?.category || (trip ? rows[i].category : "כללי"),
          product_id: p?.id,
        };
      });
      if (!items.length) return note("הוסיפו שורת מוצר");
      if (
        sum(items) !== +f.total &&
        !confirm("סכום השורות שונה מהסכום בפועל. לשמור בכל זאת?")
      )
        return;
      const receipt = JSON.stringify([
        norm(f.store),
        f.date,
        +f.total,
        norm(f.serial || ""),
      ]);
      if (
        data.history.some(
          (h) =>
            h.receipt === receipt ||
            (+h.total === +f.total &&
              new Date(h.purchased_at).toLocaleDateString("sv-SE") === f.date &&
              (!h.store || !f.store || norm(h.store) === norm(f.store)) &&
              (!f.serial || !h.receipt)),
        )
      )
        return note("קנייה זהה כבר קיימת");
      const changes = {
        products: [...products.values()],
        needs: data.needs
          .filter((n) => items.some((x) => matches(x, n)))
          .map((n) => ({ ...n, resolved: true })),
        purchase: {
          id: id(),
          store: f.store,
          total: +f.total,
          purchased_at: new Date(f.date + "T12:00:00").toISOString(),
          receipt,
          items,
          estimate,
        },
      };
      if (trip)
        Object.assign(changes, {
          cart: bought.map((x) => ({ ...x, remove: true })),
          ready: false,
        });
      write(changes);
    },
    "אישור ושמירה",
  );
  if (trip)
    dialog.querySelectorAll("fieldset button").forEach((b) => b.remove());
}

async function recognize(files) {
  const area = $("textarea");
  let worker;
  area.disabled = true;
  try {
    note("מזהה טקסט במכשיר…");
    if (!window.Tesseract)
      await new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = "ocr/tesseract.min.js";
        s.onload = resolve;
        s.onerror = reject;
        document.head.append(s);
      });
    const path = new URL("./ocr/", location.href).href;
    worker = await Tesseract.createWorker(["heb", "eng"], 1, {
      workerPath: path + "worker.min.js",
      corePath: path + "tesseract-core-lstm.wasm.js",
      langPath: path.slice(0, -1),
      workerBlobURL: false,
      errorHandler: (err) => {
        console.error(err);
        note("שגיאת זיהוי");
      },
    });
    for (const file of files) {
      const result = await worker.recognize(file);
      ocrText += "\n" + result.data.text;
      if (page === 5 && $("textarea")) $("textarea").value = ocrText;
    }
    note("בדקו את הטקסט שזוהה");
  } catch (err) {
    console.error(err);
    note("הזיהוי נכשל. אפשר להזין ידנית");
  } finally {
    area.disabled = false;
    worker?.terminate();
  }
}
window.onbeforeunload = (e) => {
  if (dirty || busy || ocrText || drafts[1] || drafts[2]) {
    e.preventDefault();
    e.returnValue = true;
  }
};
dialog.onclose = () => {
  dirty = false;
};
document.oninput = (e) => {
  if (dialog.open) dirty = true;
  const el = e.target;
  if (el.id==="quick") {
    drafts[page]=el.value;
    return previewList();
  }
  if (el.type === "search") {
    search = el.value;
    drawCatalog();
  }
  if (el.name === "reserve" && el.validity.valid) {
    reserve = +el.value;
    localStorage.reserve = reserve;
    $("#cash").textContent = money(cash(expected(planned()), reserve));
  }
  if (el.tagName === "TEXTAREA") ocrText = el.value;
};
document.onchange = async (e) => {
  const el = e.target;
  if (el.name === "photos") recognize([...el.files]);
  if (el.name === "scan" && el.files.length) {
    try {
      const [code] = await new BarcodeDetector().detect(
        await createImageBitmap(el.files[0]),
      );
      search = code.rawValue;
      $("[type=search]").value = search;
      drawCatalog();
    } catch {
      note("לא זוהה ברקוד. הקלידו אותו בחיפוש");
    }
  }
};
document.onclick = async (e) => {
  const act = e.target.closest("[data-do]")?.dataset.do;
  if (!act || busy) return;
  if (act === "register") return auth(true);
  if (!data) return;
  if (!isNaN(act)) return go(+act);
  const [a, k] = act.split(":"),
    p = by(data.products, k),
    n = by(data.needs, k),
    c = by(data.cart, k);
  switch (a) {
    case "logout":
      return logout();
    case "close":
      document.body.append($("output"));
      dialog.close();
      return refresh();
    case "pick": return chooseMatch(+k,act.split(":")[2]);
    case "batch": return submitList(false);
    case "both": return submitList(true);
    case "newSearch":
      return product({name: /^\d+$/.test(search.trim()) ? "" : search.trim()});
    case "product":
      return product(p);
    case "archive":
      if (confirm(`להסיר את ״${p.name}״ מהמאגר? היסטוריית הקניות תישמר.`))
        write({ products: [{ ...p, archived: true }] });
      break;
    case "add":
      return add(p);
    case "include":
      return add(
        data.products.find((x) => !x.archived && norm(x.name) === norm(n.name)),
        n,
      );
    case "resolve":
      return write({ needs: [{ ...n, resolved: true }] });
    case "need":
      return modal(
        "חוסר חדש",
        field("name", "מוצר", "", "text", "required") +
          number("quantity", "כמות", 1, true) +
          field("note", "הערה") +
          field("created_at", "תאריך", today(), "date", "required"),
        (f) =>
          write({
            needs: [{ ...f, id: id(), quantity: +f.quantity, resolved: false }],
          }),
      );
    case "print":
      return window.print();
    case "ready":
      return write(data.ready ? {ready:false} : {ready:true,cart:planned()});
    case "item":
      return item(c);
    case "toggle":
      return write({ cart: [{ ...c, bought: !c.bought }] });
    case "remove":
      return write({ cart: [{ ...c, remove: true }] });
    case "finish":
      return review(true);
    case "review":
      if ($("textarea").disabled) return note("המתינו לסיום הזיהוי");
      return review(false);
    case "line":
      return $("#lines").insertAdjacentHTML("beforeend", receiptRow());
    case "drop":
      return e.target.closest("fieldset").remove();
    case "scan": {
      if (!window.BarcodeDetector)
        return note("אין תמיכה בסריקה בדפדפן זה. הקלידו ברקוד בחיפוש");
      let input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.name = "scan";
      input.capture = "environment";
      input.hidden = true;
      main.append(input);
      input.click();
      break;
    }
    case "style":
      return modal(
        "התאמה במכשיר הזה",
        field("title", "שם", document.title) +
          field("color", "צבע ראשי", prefs.color || "#07594e", "color") +
          field("icon", "סמל אישי", "", "file", 'accept="image/*"'),
        async (f) => {
          prefs = { ...f, icon: await photo(f.icon, prefs.icon) };
          localStorage.shoppingStyle = JSON.stringify(prefs);
          document.body.append($("output"));
          dialog.close();
          render();
        },
      );
    case "backup": {
      if (!confirm("הקובץ מכיל נתונים משפחתיים גלויים. להוריד למכשיר?")) return;
      const link = document.createElement("a");
      link.download = "shopping-" + today() + ".json";
      link.href = URL.createObjectURL(
        new Blob([JSON.stringify(data)], { type: "application/json" }),
      );
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    }
  }
};
const installButton = document.getElementById("install");
if (installButton) window.addEventListener("beforeinstallprompt", event => {
  if (matchMedia("(display-mode: standalone)").matches) return;
  event.preventDefault();
  installButton.hidden = false;
  installButton.onclick = async () => {
    installButton.hidden = true;
    try {
      await event.prompt();
    } catch {
      note("פתחו את תפריט Chrome ובחרו הוספה למסך הבית");
    }
  };
});
if (installButton) window.addEventListener("appinstalled", () => {
  installButton.hidden = true;
});
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
window.onoffline = () => connection(false);
window.ononline = refresh;
document.onvisibilitychange = refresh;
session = (await api.auth.getSession()).data.session;
if (session) {
  brand();
  await refresh();
} else login();
setInterval(refresh, 7000);
