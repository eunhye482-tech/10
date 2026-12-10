const html = value => String(value ?? "").replace(/[&<>"']/g, character => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
})[character]);
let adminKey = "";
let posts = [];
let postKind = "content";
const entryLabels = {content:"기획전·혜택",notice:"공지사항",review:"구매 리뷰",question:"상품 문의",quote:"대량 견적","review-pending":"리뷰 검토"};
const adminStates = ["접수", "준비 중", "배송 중", "완료", "취소 요청", "반품 요청", "취소 완료", "반품 완료"];

async function request(path, body, key = "") {
  const headers = {};
  if (key) headers.Authorization = "Bearer " + key;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(path, {method:body === undefined ? "GET" : "POST",headers,body:body === undefined ? undefined : JSON.stringify(body)});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "요청 처리에 실패했습니다.");
  return data;
}

function bindForm(selector, action) {
  panel.querySelector(selector).onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit], button:not([type])");
    const fields = Object.fromEntries(new FormData(form));
    if (button) button.disabled = true;
    try { await action(fields); }
    catch (error) { status.textContent = error.message; }
    finally { if (button) button.disabled = false; }
  };
}

function field(label, name, options = "") {
  return `<label>${label} <input name="${name}" ${options} required></label>`;
}
const emailField = field("이메일","email",'type="email" autocomplete="email"');
const orderField = field("주문번호","code",'autocomplete="off"');

function orderCheckout() {
  const items = [...cart].map(([id,quantity]) => ({id,quantity}));
  const amount = items.reduce((sum,{id,quantity}) => {
    const p = products.find(product => product.id === id);
    return sum + p.price * quantity + p.delivery;
  },0);
  show(`<h2 id="dialogTitle">테스트 주문</h2><p>배송비 포함 예상 금액 <strong>${money(amount)}</strong></p><p>시안에서는 가상의 배송 정보를 사용해 주세요.</p><form id="checkout">${field("받는 분","name")}${emailField}${field("배송지","address")}<button class="primary">테스트 주문 접수</button></form>`);
  bindForm("#checkout",async fields => {
    const order = await request("/api/orders",{...fields,items});
    cart.clear();
    updateCart();
    show(`<h2 id="dialogTitle">테스트 주문 접수 완료</h2><p>주문번호 <strong>${html(order.code)}</strong></p><p>주문·배송 조회에 이 번호와 입력한 이메일을 사용하세요.</p><p>배송비 포함 합계 ${money(order.total)}</p>`);
    await refreshStore();
  });
}

const renderCart = showCart;
showCart = () => {
  renderCart();
  if (cart.size) {
    panel.insertAdjacentHTML("beforeend",'<button class="primary" id="checkoutButton">테스트 주문하기</button>');
    panel.querySelector("#checkoutButton").onclick = orderCheckout;
  }
};
cartButton.onclick = showCart;

function showLookup() {
  show(`<h2 id="dialogTitle">주문·배송 조회</h2><form id="lookupForm">${orderField}${emailField}<button class="primary">조회</button></form>`);
  bindForm("#lookupForm", async fields => renderOrder(await request("/api/orders/lookup",fields),fields));
}

function renderOrder(order,fields) {
  const actions = ["접수","준비 중"].includes(order.state) ? '<button id="requestOrder" data-kind="cancel">취소 요청</button>' :
    ["배송 중","완료"].includes(order.state) ? '<button id="requestOrder" data-kind="return">반품 요청</button>' : "";
  show(`<h2 id="dialogTitle">주문 상세</h2><p>상태 <strong>${html(order.state)}</strong></p><p>운송장 ${html(order.body.tracking || "등록 전")}</p><ul>${order.body.items.map(item => `<li>${html(item.name)} × ${item.quantity}</li>`).join("")}</ul><p>합계 ${money(order.body.total)}</p>${actions}`);
  const button = panel.querySelector("#requestOrder");
  if (button) button.onclick = async () => {
    button.disabled = true;
    try {
      const updated = await request("/api/orders/request",{...fields,kind:button.dataset.kind});
      renderOrder({...order,state:updated.state},fields);
    } catch (error) { status.textContent = error.message; button.disabled = false; }
  };
}

function showEntry(kind, title = "") {
  show(`<h2 id="dialogTitle">${entryLabels[kind]}</h2><form id="entryForm">${emailField}${kind === "review" ? orderField : ""}${field("제목","title",`value="${html(title)}"`)}<label>내용<textarea name="message" required rows="4"></textarea></label><button class="primary">접수</button></form>`);
  bindForm("#entryForm",async fields => {
    const result = await request("/api/entries",{...fields,kind});
    show(`<h2 id="dialogTitle">접수 완료</h2>${kind === "review" ? "<p>확인 후 구매 리뷰에 공개됩니다.</p>" : `<p>접수 번호 <strong>${html(result.code)}</strong></p><p>문의 조회에서 답변을 확인할 수 있습니다.</p>`}`);
  });
}

function showInquiryLookup() {
  show(`<h2 id="dialogTitle">문의 조회</h2><form id="inquiryLookup">${field("접수 번호","code",'autocomplete="off"')}${emailField}<button class="primary">답변 확인</button></form>`);
  bindForm("#inquiryLookup",async fields => {
    const entry = await request("/api/entries/lookup",fields);
    show(`<h2 id="dialogTitle">${html(entry.title)}</h2><p style="white-space:pre-wrap">${html(entry.reply || "답변을 준비하고 있습니다.")}</p>`);
  });
}

showQuote = product => showEntry("quote",product.name);

function renderPosts() {
  const selected = posts.filter(post => post.kind === postKind);
  document.querySelector("#storePosts").innerHTML = selected.map(post => `<article class="card"><div><small>${entryLabels[post.kind]}</small><h3>${html(post.title)}</h3><p style="white-space:pre-wrap">${html(post.message)}</p>${post.reply ? `<p>운영자 답변 · ${html(post.reply)}</p>` : ""}</div></article>`).join("") || "<p>등록된 게시물이 없습니다.</p>";
  for (const tab of document.querySelectorAll("[data-post-kind]")) tab.setAttribute("aria-pressed",String(tab.dataset.postKind === postKind));
}

async function refreshStore() {
  const data = await request("/api/store");
  posts = data.posts;
  products = data.products.map(product => ({
    ...product,
    name:html(product.name), desc:html(product.desc),
    category:html(product.category), image:html(product.image)
  }));
  for (const product of data.products) {
    if (![...category.options].some(option => option.value === html(product.category))) {
      category.add(new Option(product.category,html(product.category)));
    }
  }
  productMenu.replaceChildren();
  for (const product of products) {
    const button = document.createElement("button");
    button.textContent = data.products.find(item => item.id === product.id).name;
    button.onclick = () => showProduct(product);
    productMenu.append(button);
  }
  renderCatalog();
  renderPosts();
}

function adminLogin() {
  show(`<h2 id="dialogTitle">관리자 로그인</h2><form id="adminLogin">${field("관리자 키","key",'type="password" autocomplete="off"')}<button class="primary">로그인</button></form>`);
  bindForm("#adminLogin",async ({key}) => {
    const data = await request("/api/admin/data",undefined,key);
    adminKey = key;
    showAdmin(data);
  });
}

async function reloadAdmin() {
  showAdmin(await request("/api/admin/data",undefined,adminKey));
}

function showAdmin(data) {
  show(`<h2 id="dialogTitle">쇼핑몰 관리</h2><div class="actions"><button id="newProduct">상품 등록</button><button id="newPost">콘텐츠·공지 작성</button><button id="adminLogout">로그아웃</button></div>
  <h3>상품·재고</h3>${data.products.map(p=>`<div class="line"><span>${html(p.name)} · ${p.stock}개</span><button data-edit-product="${html(p.id)}">편집</button></div>`).join("")}
  <h3>주문·배송</h3>${data.orders.map(o=>`<div class="line"><span>${html(o.body.name)} · ${html(o.state)} · ${money(o.body.total)}</span><button data-edit-order="${html(o.code)}">처리</button></div>`).join("") || "<p>접수된 주문이 없습니다.</p>"}
  <h3>문의·견적·리뷰</h3>${data.entries.filter(e=>!["notice","content"].includes(e.kind)).map(e=>`<div class="line"><span>${entryLabels[e.kind]} · ${html(e.body.title)}</span><button data-edit-entry="${e.id}">확인</button></div>`).join("") || "<p>접수된 문의가 없습니다.</p>"}`);
  panel.querySelector("#newProduct").onclick = () => editProduct({});
  panel.querySelector("#newPost").onclick = editPost;
  panel.querySelector("#adminLogout").onclick = () => {adminKey = ""; dialog.close();};
  for (const button of panel.querySelectorAll("[data-edit-product]")) button.onclick = () => editProduct(data.products.find(p=>p.id===button.dataset.editProduct));
  for (const button of panel.querySelectorAll("[data-edit-order]")) button.onclick = () => editOrder(data.orders.find(o=>o.code===button.dataset.editOrder));
  for (const button of panel.querySelectorAll("[data-edit-entry]")) button.onclick = () => editEntry(data.entries.find(e=>e.id===Number(button.dataset.editEntry)));
}

function editProduct(product) {
  const value = key => `value="${html(product[key])}"`;
  const image = product.image ? imageUrl(product.image) : "";
  const number = (label,key) => field(label,key,`type="number" min="0" ${value(key)}`);
  show(`<h2 id="dialogTitle">상품 편집</h2><form id="adminForm">${field("상품 코드","id",`${value("id")} ${product.id ? "readonly" : ""}`)}${field("상품명","name",value("name"))}${field("카테고리","category",value("category"))}${field("대표 사진 URL","image",`type="url" value="${html(image)}"`)}<label>상품 설명<textarea name="desc" rows="4">${html(product.desc)}</textarea></label>${number("판매가","price")}${number("배송비","delivery")}${number("재고","stock")}<button class="primary">저장</button></form>`);
  bindForm("#adminForm",async fields => {
    await request("/api/admin/product",{...fields,price:Number(fields.price),delivery:Number(fields.delivery),stock:Number(fields.stock)},adminKey);
    await refreshStore();
    await reloadAdmin();
  });
}

function editOrder(order) {
  show(`<h2 id="dialogTitle">주문 처리</h2><p>${html(order.body.name)} · ${html(order.email)}</p><p>${html(order.body.address)}</p><ul>${order.body.items.map(item=>`<li>${html(item.name)} × ${item.quantity}</li>`).join("")}</ul><form id="adminForm"><label>상태 <select name="state">${adminStates.map(state=>`<option ${state===order.state?"selected":""}>${state}</option>`).join("")}</select></label><label>운송장 번호 <input name="tracking" value="${html(order.body.tracking)}"></label><button class="primary">저장</button></form>`);
  bindForm("#adminForm",async fields => { await request("/api/admin/order",{...fields,code:order.code},adminKey); await reloadAdmin(); });
}

function editEntry(entry) {
  show(`<h2 id="dialogTitle">${html(entry.body.title)}</h2><p style="white-space:pre-wrap">${html(entry.body.message)}</p><form id="adminForm"><label>답변<textarea name="reply" rows="4">${html(entry.reply)}</textarea></label>${entry.kind==="review-pending"?'<label><input type="checkbox" name="publish"> 리뷰 공개</label>':""}<button class="primary">저장</button></form>`);
  bindForm("#adminForm",async fields => { await request("/api/admin/entry",{id:entry.id,reply:fields.reply,publish:fields.publish==="on"},adminKey); await refreshStore(); await reloadAdmin(); });
}

function editPost() {
  show(`<h2 id="dialogTitle">콘텐츠·공지 작성</h2><form id="adminForm"><label>분류 <select name="kind"><option value="content">기획전·혜택</option><option value="notice">공지사항</option></select></label>${field("제목","title")}<label>내용<textarea name="message" required rows="5"></textarea></label><button class="primary">게시</button></form>`);
  bindForm("#adminForm",async fields => { await request("/api/admin/post",fields,adminKey); await refreshStore(); await reloadAdmin(); });
}

document.querySelector("#postTabs").onclick = event => {
  const tab = event.target.closest("[data-post-kind]");
  if (tab) { postKind = tab.dataset.postKind; renderPosts(); }
};
const actions = {lookup:showLookup,question:()=>showEntry("question"),review:()=>showEntry("review"),inquiry:showInquiryLookup,admin:adminLogin};
document.body.addEventListener("click",event => {
  const button = event.target.closest("[data-shop-action]");
  if (button) actions[button.dataset.shopAction]?.();
});
document.querySelector("footer").insertAdjacentHTML("beforeend",' · <button data-shop-action="inquiry">문의 조회</button> <button data-shop-action="admin">관리자</button>');
refreshStore().catch(() => {
  posts = [
    {kind:"content",title:"동절기 현장 준비",message:"제설함과 현장 안전용품을 살펴보세요."},
    {kind:"content",title:"사업장 대량 구매",message:"상품 상세에서 필요한 품목의 대량 견적을 요청할 수 있습니다."}
  ];
  renderPosts();
});
