import { createServer } from "node:http";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, createReadStream, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const file = name => new URL(name, import.meta.url);
const db = new DatabaseSync(process.env.SHOP_DATABASE || file("shop-data.sqlite"));
db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS stock (id TEXT PRIMARY KEY, remaining INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, body TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS orders (
    code TEXT PRIMARY KEY, email TEXT NOT NULL, body TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT '접수', created TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY, kind TEXT NOT NULL, body TEXT NOT NULL,
    reply TEXT NOT NULL DEFAULT '', created TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);
const source = readFileSync(file("index.html"), "utf8");
const { products: initialProducts } = await import("data:text/javascript," + encodeURIComponent(
  source.match(/let products = \[[\s\S]*?\n\];/)[0].replace("let products", "export const products")
));
const saveProduct = db.prepare("INSERT OR REPLACE INTO products VALUES (?, ?)");
const addStock = db.prepare("INSERT OR IGNORE INTO stock VALUES (?, ?)");
const initialStock = 50;
for (const product of initialProducts) {
  db.prepare("INSERT OR IGNORE INTO products VALUES (?, ?)").run(product.id, JSON.stringify(product));
  addStock.run(product.id, product.stock ?? initialStock);
}

const types = {
  "/": ["index.html", "text/html; charset=utf-8"],
  "/index.html": ["index.html", "text/html; charset=utf-8"],
  "/shop.js": ["shop.js", "text/javascript; charset=utf-8"],
  "/product-details.js": ["product-details.js", "text/javascript; charset=utf-8"],
  "/safety-intro.mp4": ["safety-intro.mp4", "video/mp4"],
  "/safety-poster.jpg": ["safety-poster.jpg", "image/jpeg"]
};

function send(response, value, status = 200) {
  response.writeHead(status, {"Content-Type":"application/json; charset=utf-8", "Cache-Control":"no-store"});
  response.end(JSON.stringify(value));
}

function fail(message, status = 400) {
  throw Object.assign(new Error(message), {status});
}

async function readBody(request) {
  if (!request.headers["content-type"]?.startsWith("application/json")) fail("JSON 요청이 필요합니다.", 415);
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 64000) fail("입력 내용이 너무 큽니다.", 413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString()); }
  catch { fail("입력 형식을 확인해 주세요."); }
}

const clean = (value, size) => typeof value === "string" ? value.trim().slice(0, size) : "";
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const stateList = ["접수", "준비 중", "배송 중", "완료", "취소 요청", "반품 요청", "취소 완료", "반품 완료"];
const productList = () => db.prepare("SELECT p.body,s.remaining FROM products p JOIN stock s ON s.id=p.id")
  .all().map(row => ({...JSON.parse(row.body), stock:row.remaining}));
const publicPosts = () => db.prepare("SELECT id,kind,body,reply,created FROM entries WHERE kind IN ('notice','content','review') ORDER BY id DESC")
  .all().map(({id,kind,body,reply,created}) => {
    const {title,message} = JSON.parse(body);
    return {id,kind,title,message,reply,created};
  });

function isAdmin(request) {
  const secret = process.env.SHOP_ADMIN_KEY;
  const token = request.headers.authorization?.slice(7);
  if (!secret || secret.length < 24 || !request.headers.authorization?.startsWith("Bearer ") || !token) return false;
  const actual = Buffer.from(token);
  const expected = Buffer.from(secret);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function createOrder(input) {
  const email = clean(input.email, 254).toLowerCase();
  const name = clean(input.name, 100);
  const address = clean(input.address, 300);
  if (!name || !address || !validEmail(email) || !Array.isArray(input.items) || !input.items.length || input.items.length > 100) fail("주문 정보와 상품을 확인해 주세요.");
  const catalog = new Map(productList().map(item => [item.id, item]));
  const quantities = new Map();
  for (const {id, quantity} of input.items) {
    const total = (quantities.get(id) || 0) + quantity;
    if (!catalog.has(id) || !Number.isSafeInteger(quantity) || quantity < 1 || total > 999) fail("상품 또는 수량을 확인해 주세요.");
    quantities.set(id, total);
  }
  const items = [...quantities].map(([id, quantity]) => {
    const {name,price,delivery} = catalog.get(id);
    return {id,name,price,delivery,quantity};
  });
  const total = items.reduce((sum, item) => sum + item.price * item.quantity + item.delivery, 0);
  const code = randomBytes(12).toString("hex");
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const {id, quantity} of items) {
      const result = db.prepare("UPDATE stock SET remaining=remaining-? WHERE id=? AND remaining>=?").run(quantity,id,quantity);
      if (!result.changes) fail("재고가 부족한 상품이 있습니다.", 409);
    }
    db.prepare("INSERT INTO orders (code,email,body) VALUES (?,?,?)").run(code,email,JSON.stringify({name,address,items,total}));
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return {code,total,state:"접수"};
}

function lookup(input) {
  const row = db.prepare("SELECT code,state,body,created FROM orders WHERE code=? AND email=?")
    .get(clean(input.code, 80), clean(input.email, 254).toLowerCase());
  if (!row) fail("주문번호와 이메일을 확인해 주세요.", 404);
  return {...row, body:JSON.parse(row.body)};
}

function changeOrder(code, state, tracking) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const row = db.prepare("SELECT body,state FROM orders WHERE code=?").get(code);
    if (!row) fail("주문을 찾을 수 없습니다.",404);
    const body = JSON.parse(row.body);
    const terminal = ["취소 완료","반품 완료"];
    if (terminal.includes(row.state) && row.state !== state) fail("종료된 주문은 상태를 바꿀 수 없습니다.",409);
    if (!terminal.includes(row.state) && terminal.includes(state)) {
      for (const {id,quantity} of body.items) db.prepare("UPDATE stock SET remaining=remaining+? WHERE id=?").run(quantity,id);
    }
    if (tracking !== undefined) body.tracking = clean(tracking,100);
    db.prepare("UPDATE orders SET state=?,body=? WHERE code=?").run(state,JSON.stringify(body),code);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function productUpdate(input) {
  const id = clean(input.id,80);
  const name = clean(input.name,160);
  const category = clean(input.category,60);
  const image = clean(input.image,2000);
  const numbers = [input.price,input.delivery,input.stock];
  if (!/^[\w-]+$/.test(id) || !name || !category || !/^https:\/\//.test(image) ||
      numbers.some(value => !Number.isSafeInteger(value) || value < 0 || value > 100000000)) fail("상품 입력값과 HTTPS 사진 주소를 확인해 주세요.");
  const old = db.prepare("SELECT body FROM products WHERE id=?").get(id);
  saveProduct.run(id,JSON.stringify({...old && JSON.parse(old.body),id,name,category,image,desc:clean(input.desc,1500),price:input.price,delivery:input.delivery}));
  db.prepare("INSERT OR REPLACE INTO stock VALUES (?, ?)").run(id,input.stock);
}

async function api(request, response, path) {
  if (request.method === "GET" && path === "/api/store") return send(response,{products:productList(),posts:publicPosts()});
  if (path.startsWith("/api/admin/") && !isAdmin(request)) fail("관리자 키를 확인해 주세요.",401);
  if (request.method === "GET" && path === "/api/admin/data") {
    return send(response,{
      products:productList(),
      orders:db.prepare("SELECT * FROM orders ORDER BY created DESC LIMIT 300").all().map(row => ({...row,body:JSON.parse(row.body)})),
      entries:db.prepare("SELECT * FROM entries ORDER BY id DESC LIMIT 300").all().map(row => ({...row,body:JSON.parse(row.body)}))
    });
  }
  if (request.method !== "POST") fail("페이지를 찾을 수 없습니다.",404);
  const input = await readBody(request);
  switch (path) {
    case "/api/orders": return send(response,createOrder(input),201);
    case "/api/orders/lookup": return send(response,lookup(input));
    case "/api/orders/request": {
      const row = lookup(input);
      const wanted = input.kind === "return" ? "반품 요청" : "취소 요청";
      const allowed = wanted === "취소 요청" ? ["접수","준비 중"] : ["배송 중","완료"];
      if (!allowed.includes(row.state)) fail("현재 상태에서는 이 요청을 접수할 수 없습니다.",409);
      changeOrder(row.code,wanted);
      return send(response,{state:wanted});
    }
    case "/api/entries": {
      if (!["quote","question","review"].includes(input.kind)) fail("문의 유형을 확인해 주세요.");
      const title = clean(input.title,160);
      const message = clean(input.message,2500);
      const email = clean(input.email,254).toLowerCase();
      if (!title || !message || !validEmail(email)) fail("제목, 내용, 이메일을 확인해 주세요.");
      const code = randomBytes(12).toString("hex");
      const data = {title,message,email,code};
      let kind = input.kind;
      if (kind === "review") {
        const order = lookup(input);
        if (order.state !== "완료") fail("배송 완료된 주문의 리뷰를 남길 수 있습니다.");
        data.order = order.code;
        delete data.email;
        delete data.code;
        kind = "review-pending";
      }
      const created = db.prepare("INSERT INTO entries(kind,body) VALUES (?,?)").run(kind,JSON.stringify(data));
      return send(response,{id:Number(created.lastInsertRowid),code},201);
    }
    case "/api/entries/lookup": {
      const row = db.prepare("SELECT body,reply FROM entries WHERE kind IN ('quote','question') AND json_extract(body,'$.code')=? AND json_extract(body,'$.email')=?")
        .get(clean(input.code,24),clean(input.email,254).toLowerCase());
      if (!row) fail("접수 번호와 이메일을 확인해 주세요.",404);
      return send(response,{title:JSON.parse(row.body).title,reply:row.reply});
    }
    case "/api/admin/product":
      productUpdate(input);
      return send(response,{ok:true});
    case "/api/admin/order":
      if (!stateList.includes(input.state)) fail("주문 상태를 확인해 주세요.");
      changeOrder(clean(input.code,80),input.state,input.tracking);
      return send(response,{ok:true});
    case "/api/admin/entry": {
      const entry = db.prepare("SELECT kind FROM entries WHERE id=?").get(Number(input.id));
      if (!entry) fail("항목을 찾을 수 없습니다.",404);
      const kind = entry.kind === "review-pending" && input.publish === true ? "review" : entry.kind;
      db.prepare("UPDATE entries SET reply=?, kind=? WHERE id=?").run(clean(input.reply,2500),kind,Number(input.id));
      return send(response,{ok:true});
    }
    case "/api/admin/post": {
      const data = {title:clean(input.title,160),message:clean(input.message,2500)};
      if (!["content","notice"].includes(input.kind) || !data.title || !data.message) fail("게시물 정보를 확인해 주세요.");
      db.prepare("INSERT INTO entries(kind,body) VALUES (?,?)").run(input.kind,JSON.stringify(data));
      return send(response,{ok:true},201);
    }
    default: fail("페이지를 찾을 수 없습니다.",404);
  }
}

createServer(async (request,response) => {
  try {
    const path = new URL(request.url,"http://localhost").pathname;
    response.setHeader("X-Content-Type-Options","nosniff");
    response.setHeader("Referrer-Policy","strict-origin-when-cross-origin");
    if (path.startsWith("/api/")) return await api(request,response,path);
    if (!Object.hasOwn(types,path) || !["GET","HEAD"].includes(request.method)) return send(response,{error:"페이지를 찾을 수 없습니다."},404);
    const [name,type] = types[path];
    const asset = file(name);
    const size = statSync(asset).size;
    let start = 0;
    let end = size - 1;
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range || "");
    if (range) {
      start = Number(range[1]);
      end = range[2] ? Math.min(Number(range[2]),end) : end;
      if (start > end) {
        response.writeHead(416,{"Content-Range":`bytes */${size}`});
        return response.end();
      }
      response.setHeader("Content-Range",`bytes ${start}-${end}/${size}`);
    }
    response.writeHead(range ? 206 : 200,{"Content-Type":type,"Content-Length":end-start+1,"Accept-Ranges":"bytes"});
    if (request.method === "HEAD") return response.end();
    createReadStream(asset,{start,end}).pipe(response);
  } catch (error) {
    if (!error.status) console.error(error);
    if (!response.headersSent) send(response,{error:error.status ? error.message : "처리 중 오류가 발생했습니다."},error.status || 500);
    else response.end();
  }
}).listen(Number(process.env.PORT || 4170),process.env.SHOP_HOST || "127.0.0.1",() => {
  console.log(`현장상점 http://${process.env.SHOP_HOST || "127.0.0.1"}:${process.env.PORT || 4170}`);
});

