// 현장상점 쇼핑몰 기능 (포트폴리오 시안)
// 회원가입·로그인, 장바구니, 주문서, 결제창(시안), 주문 단계, 취소·반품, 구매확정, 리뷰, 상품 문의, 마이페이지, 관리자.
// 서버(shop-server.mjs) 없이도 동작하도록 모든 데이터는 이 브라우저(localStorage)에 저장합니다.
(() => {
  const SIGNUP_COUPON = 10000;
  const POINT_RATE = 0.01;          // 구매확정 시 결제금액의 1% 적립
  const REVIEW_POINT = 500;         // 글 리뷰 적립금
  const PHOTO_REVIEW_POINT = 1000;  // 사진 리뷰 적립금
  const STEP_MINUTES = 1;           // 시안: 1분마다 배송 단계 자동 진행
  const BANK = "현장은행 000-0000-0000-00 (예금주: 현장상점, 시안용)";
  const CARRIER = "현장택배";

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
  const find = id => products.find(product => product.id === id);
  const now = () => new Date().toISOString();
  const when = iso => new Date(iso).toLocaleString("ko-KR", {year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"});
  const day = iso => new Date(iso).toLocaleDateString("ko-KR");
  const mask = name => { const s = String(name || "고객"); return s.length <= 1 ? s : s.length === 2 ? s[0] + "*" : s[0] + "*".repeat(s.length - 2) + s.at(-1); };
  const stars = n => `<span class="stars" aria-label="별점 ${n}점">${"★".repeat(n)}<span>${"★".repeat(5 - n)}</span></span>`;
  const uid = prefix => prefix + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();

  const store = {
    get: (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
    set: (key, value) => {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; }
      catch { status.textContent = "저장 공간이 가득 찼습니다. 사진을 줄이거나 오래된 데이터를 지워 주세요."; return false; }
    }
  };
  const members = () => store.get("hs-members", {});
  const me = () => members()[store.get("hs-session", "")] || null;
  const saveMember = member => { const all = members(); all[member.email] = member; store.set("hs-members", all); };
  const orders = () => store.get("hs-orders", []);
  const saveOrders = list => store.set("hs-orders", list);
  const reviews = () => store.get("hs-reviews", []);
  const qnas = () => store.get("hs-qna", []);

  // ===================== 재고 =====================
  // 입고 등록한 상품만 재고를 관리합니다 (등록 전 상품은 '미관리'로 제한 없이 판매).
  const stockMap = () => store.get("hs-stock", {});
  const stockOf = id => { const map = stockMap(); return id in map ? map[id] : null; };
  const available = id => stockOf(id) ?? Infinity;
  const stockLog = () => store.get("hs-stock-log", []);
  const LOW_STOCK = 5;
  function writeStock(id, change, reason, ref = "", setTo = null) {
    const map = stockMap();
    const before = id in map ? map[id] : 0;
    if (setTo === null && !(id in map) && !["입고"].includes(reason)) return;
    const after = setTo !== null ? setTo : before + change;
    map[id] = after;
    store.set("hs-stock", map);
    const product = find(id);
    store.set("hs-stock-log", [{id: uid("S"), productId: id, name: product?.name || id, change: after - before, after, reason, ref, at: now()}, ...stockLog()].slice(0, 500));
    applyStock();
  }
  function applyStock() {
    const map = stockMap();
    for (const product of products) if (product.id in map) { product.stock = map[product.id]; product.stockUnverified = false; }
  }
  function stockOut(order) {
    for (const item of order.items) writeStock(item.id, -item.quantity, "판매", order.code);
    order.stockOut = true;
  }
  function restoreStock(code, reason) {
    const order = orders().find(o => o.code === code);
    if (!order || !order.stockOut || order.stockRestored) return;
    for (const item of order.items) writeStock(item.id, item.quantity, reason, code);
    updateOrder(code, o => { o.stockRestored = true; });
  }
  function markSoldOut() {
    for (const card of document.querySelectorAll(".deal-card[data-open], .promo-item[data-open]")) {
      const left = stockOf(card.dataset.open);
      card.classList.toggle("soldout", left !== null && left <= 0);
    }
  }

  // 서버가 있으면(로컬에서 start-shop.ps1로 실행) 기존 서버 기능, 없으면 이 시안 기능 사용
  let serverAvailable = false;
  fetch("/api/store").then(response => { serverAvailable = response.ok && (response.headers.get("content-type") || "").includes("json"); }).catch(() => {});

  const open = html => { show(html); panel.classList.add("member-dialog"); };
  dialog.addEventListener("close", () => panel.classList.remove("member-dialog"));
  const flash = text => { status.textContent = text; };

  function addPoints(member, amount, reason) {
    if (!member || !amount) return;
    member.points = (member.points || 0) + amount;
    member.pointLog = [{amount, reason, at: now()}, ...(member.pointLog || [])];
    saveMember(member);
  }

  // ===================== 상단 회원 메뉴 =====================
  function renderMemberBar() {
    const links = document.querySelector("#memberLinks");
    if (!links) return;
    const member = me();
    const coupons = member ? member.coupons.filter(c => !c.used).length : 0;
    links.innerHTML = (member
      ? `<li><button type="button" data-mall="mypage" class="strong">${esc(member.name)}님</button></li>
         <li><button type="button" data-mall="mypage" data-arg="coupons">쿠폰 ${coupons}</button></li>
         <li><button type="button" data-mall="mypage" data-arg="points">적립금 ${money(member.points || 0)}</button></li>
         <li><button type="button" data-mall="logout">로그아웃</button></li>`
      : `<li><button type="button" data-mall="login">로그인</button></li>
         <li><button type="button" data-mall="signup" class="strong">회원가입</button></li>`) +
      `<li><button type="button" data-mall="orders">주문/배송조회</button></li>
       <li><button type="button" data-mall="notice">공지사항</button></li>
       <li><button type="button" data-mall="cs">고객센터</button></li>`;
  }

  // ===================== 회원가입·로그인 =====================
  function showSignup() {
    open(`<h2 id="dialogTitle">회원가입</h2>
      <div class="coupon-ticket"><span>신규 가입 즉시 지급<br><small>3만원 이상 구매 시 사용</small></span><strong>${money(SIGNUP_COUPON)}</strong></div>
      <form id="signupForm">
        <label>이름 <input type="text" name="name" autocomplete="name" required maxlength="20"></label>
        <label>이메일 (아이디) <input type="email" name="email" autocomplete="email" required></label>
        <label>휴대폰 <input type="tel" name="phone" autocomplete="tel" placeholder="010-0000-0000" required></label>
        <label>비밀번호 <input type="password" name="password" autocomplete="new-password" minlength="4" required></label>
        <label class="check"><input type="checkbox" required> [필수] 이용약관 동의</label>
        <label class="check"><input type="checkbox" required> [필수] 개인정보 수집·이용 동의</label>
        <label class="check"><input type="checkbox" name="marketing"> [선택] 할인·이벤트 소식 받기</label>
        <button class="primary">가입하고 쿠폰 받기</button>
        <p class="note">포트폴리오 시안입니다. 정보는 이 브라우저에만 저장되고, 비밀번호는 저장하지 않습니다.</p>
      </form>`);
    panel.querySelector("#signupForm").onsubmit = event => {
      event.preventDefault();
      const f = Object.fromEntries(new FormData(event.currentTarget));
      const email = f.email.trim().toLowerCase();
      if (members()[email]) return flash("이미 가입된 이메일입니다. 로그인해 주세요.");
      const member = {name: f.name.trim(), email, phone: f.phone.trim(), marketing: !!f.marketing, joined: now(), points: 0, pointLog: [],
        coupons: [{id: "WELCOME", title: "신규가입 축하 쿠폰", amount: SIGNUP_COUPON, min: 30000, used: false}]};
      saveMember(member);
      store.set("hs-session", email);
      renderMemberBar();
      open(`<h2 id="dialogTitle">가입을 축하합니다! 🎉</h2><p>${esc(member.name)}님께 쿠폰이 발급되었습니다.</p>
        <div class="coupon-ticket"><span>신규가입 축하 쿠폰<br><small>3만원 이상 구매 시 · 주문서에서 선택</small></span><strong>${money(SIGNUP_COUPON)}</strong></div>
        <button class="primary" data-mall="close-scroll">쇼핑하러 가기</button>`);
    };
  }

  function showLogin(next) {
    open(`<h2 id="dialogTitle">로그인</h2><form id="loginForm">
        <label>이메일 <input type="email" name="email" autocomplete="email" required></label>
        <label>비밀번호 <input type="password" name="password" autocomplete="current-password" required></label>
        <button class="primary">로그인</button></form>
      <div class="actions"><button type="button" data-mall="signup">회원가입 (${money(SIGNUP_COUPON)} 쿠폰)</button><button type="button" data-mall="orders">비회원 주문조회</button></div>
      <p class="note">시안용 로그인입니다. 이 브라우저에서 가입한 이메일로 로그인됩니다.</p>`);
    panel.querySelector("#loginForm").onsubmit = event => {
      event.preventDefault();
      const email = new FormData(event.currentTarget).get("email").trim().toLowerCase();
      if (!members()[email]) return flash("가입 정보가 없습니다. 회원가입을 먼저 해 주세요.");
      store.set("hs-session", email);
      renderMemberBar();
      if (typeof next === "function") next(); else dialog.close();
    };
  }

  // ===================== 장바구니 =====================
  function cartLines() {
    return [...cart].map(([id, quantity]) => ({product: find(id), quantity})).filter(line => line.product);
  }
  function deliveryFee(lines, goods) {
    if (!lines.length) return 0;
    return goods >= 50000 ? 0 : Math.max(...lines.map(line => line.product.delivery || 0));
  }
  const priceCell = product => product.originalPrice
    ? `<s class="muted">${money(product.originalPrice)}</s> <strong>${money(product.price)}</strong>` : `<strong>${money(product.price)}</strong>`;

  function showMallCart() {
    const lines = cartLines();
    const goods = lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
    const fee = deliveryFee(lines, goods);
    open(`<h2 id="dialogTitle">장바구니</h2>
      ${lines.length ? `<ul class="cart-list">${lines.map(({product, quantity}) => `<li>
          <img src="${imageUrl(product.image)}" alt="">
          <div><b>${esc(product.name)}</b><span>${priceCell(product)}</span>
            <span class="qty"><button type="button" data-mall="qty" data-arg="${product.id}" data-step="-1" aria-label="수량 줄이기">−</button><output>${quantity}</output><button type="button" data-mall="qty" data-arg="${product.id}" data-step="1" aria-label="수량 늘리기">+</button></span></div>
          <button type="button" class="link" data-mall="remove" data-arg="${product.id}">삭제</button></li>`).join("")}</ul>
        <div class="line"><span>상품 금액</span><strong>${money(goods)}</strong></div>
        <div class="line"><span>배송비 <small class="muted">(5만원 이상 무료)</small></span><strong>${money(fee)}</strong></div>
        <div class="line total"><span>합계</span><strong>${money(goods + fee)}</strong></div>
        <button class="primary wide" data-mall="checkout">주문하기</button>`
      : `<p>장바구니가 비어 있습니다.</p><button class="primary" data-mall="close-scroll">상품 보러 가기</button>`}`);
  }

  // ===================== 주문서 → 결제 =====================
  function showCheckout() {
    const lines = cartLines();
    if (!lines.length) return showMallCart();
    const member = me();
    const goods = lines.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
    const fee = deliveryFee(lines, goods);
    const coupons = member ? member.coupons.filter(c => !c.used) : [];
    open(`<h2 id="dialogTitle">주문서 작성</h2>
      ${member ? "" : `<p class="note">비회원으로 주문합니다. <button type="button" data-mall="login-checkout">로그인</button>하면 쿠폰·적립금을 쓸 수 있어요.</p>`}
      <form id="checkoutForm">
        <h3>주문 상품 ${lines.length}종</h3>
        <ul class="cart-list compact">${lines.map(({product, quantity}) => `<li><img src="${imageUrl(product.image)}" alt=""><div><b>${esc(product.name)}</b><span>${money(product.price)} × ${quantity}</span></div></li>`).join("")}</ul>
        <h3>배송지</h3>
        <label>받는 분 <input type="text" name="name" value="${esc(member?.name || "")}" autocomplete="name" required></label>
        <label>휴대폰 <input type="tel" name="phone" value="${esc(member?.phone || "")}" autocomplete="tel" required></label>
        <label>이메일 (주문 조회용) <input type="email" name="email" value="${esc(member?.email || "")}" autocomplete="email" required></label>
        <label>주소 <input type="text" name="address" value="${esc(member?.address || "")}" autocomplete="street-address" placeholder="시/군/구, 도로명, 상세주소" required></label>
        <label>배송 메모 <select name="memo"><option>문 앞에 놓아 주세요</option><option>경비실에 맡겨 주세요</option><option>현장 사무실로 전달해 주세요</option><option>배송 전 연락 바랍니다</option></select></label>
        ${member ? `<h3>할인</h3>
          <label>쿠폰 <select name="coupon"><option value="">사용 안 함</option>${coupons.map(c => `<option value="${c.id}" ${goods < c.min ? "disabled" : ""}>${esc(c.title)} -${money(c.amount)}${goods < c.min ? ` (${money(c.min)} 이상)` : ""}</option>`).join("")}</select></label>
          <label>적립금 <span class="inline"><input type="number" name="points" min="0" max="${member.points || 0}" step="10" value="0"> <small class="muted">보유 ${money(member.points || 0)}</small> <button type="button" data-mall="use-all-points">모두 사용</button></span></label>` : ""}
        <h3>결제 수단</h3>
        <div class="pay-methods">${["신용·체크카드", "실시간 계좌이체", "무통장입금", "간편결제"].map((m, i) => `<label><input type="radio" name="method" value="${m}" ${i === 0 ? "checked" : ""}><span>${m}</span></label>`).join("")}</div>
        <div class="summary">
          <div class="line"><span>상품 금액</span><strong>${money(goods)}</strong></div>
          <div class="line"><span>배송비</span><strong>${money(fee)}</strong></div>
          <div class="line"><span>쿠폰 할인</span><strong id="sumCoupon">-0원</strong></div>
          <div class="line"><span>적립금 사용</span><strong id="sumPoints">-0원</strong></div>
          <div class="line total"><span>최종 결제 금액</span><strong id="sumTotal">${money(goods + fee)}</strong></div>
        </div>
        <label class="check"><input type="checkbox" required> 주문 내용을 확인했으며 결제에 동의합니다 (필수)</label>
        <button class="primary wide" id="payButton">결제하기</button>
        <p class="note">포트폴리오 시안이라 실제 결제는 일어나지 않습니다.</p>
      </form>`);
    const form = panel.querySelector("#checkoutForm");
    const calc = () => {
      const f = new FormData(form);
      const coupon = coupons.find(c => c.id === f.get("coupon"));
      const couponAmount = coupon ? Math.min(coupon.amount, goods) : 0;
      let points = Math.max(0, Math.floor(Number(f.get("points") || 0) / 10) * 10);
      points = Math.min(points, member?.points || 0, goods + fee - couponAmount);
      const total = goods + fee - couponAmount - points;
      panel.querySelector("#sumCoupon").textContent = "-" + money(couponAmount);
      panel.querySelector("#sumPoints").textContent = "-" + money(points);
      panel.querySelector("#sumTotal").textContent = money(total);
      panel.querySelector("#payButton").textContent = money(total) + " 결제하기";
      return {coupon, couponAmount, points, total};
    };
    form.oninput = calc;
    form.onchange = calc;
    calc();
    form.onsubmit = event => {
      event.preventDefault();
      const short = lines.find(({product, quantity}) => quantity > available(product.id));
      if (short) return flash(`${short.product.name}: 재고가 ${Math.max(0, available(short.product.id))}개 남아 있어요. 수량을 줄여 주세요.`);
      const f = Object.fromEntries(new FormData(form));
      const {coupon, couponAmount, points, total} = calc();
      const order = {
        code: "HS" + new Date().toISOString().slice(2, 10).replace(/-/g, "") + String(Math.floor(Math.random() * 90000) + 10000),
        email: f.email.trim().toLowerCase(), member: member?.email || null, name: f.name.trim(), phone: f.phone.trim(), address: f.address.trim(), memo: f.memo,
        items: lines.map(({product, quantity}) => ({id: product.id, name: product.name, image: product.image, price: product.price, quantity, reviewed: false})),
        goods, delivery: fee, couponId: coupon?.id || null, couponTitle: coupon?.title || "", couponAmount, pointsUsed: points, total, method: f.method,
        created: now(), history: [], auto: true
      };
      if (member && f.address) { member.address = f.address.trim(); saveMember(member); }
      paymentWindow(order);
    };
  }

  function paymentWindow(order) {
    open(`<h2 id="dialogTitle">결제</h2>
      <div class="pg-window"><div class="pg-head"><b>현장상점 안전결제</b><small>시안용 결제창</small></div>
        <p>${esc(order.method)}</p><strong class="pg-amount">${money(order.total)}</strong>
        <div class="pg-progress"><i></i></div><p class="note" id="pgText">결제를 요청하고 있습니다…</p></div>`);
    const text = panel.querySelector("#pgText");
    setTimeout(() => { if (text.isConnected) text.textContent = "승인 중입니다…"; }, 800);
    setTimeout(() => completeOrder(order), 1700);
  }

  function setState(order, state, note = "") {
    order.state = state;
    order.history.push({state, at: now(), note});
    if (state === "배송중" && !order.tracking) order.tracking = "6" + String(Math.floor(Math.random() * 1e11)).padStart(11, "0");
  }

  function completeOrder(order) {
    const isBank = order.method === "무통장입금";
    setState(order, isBank ? "입금대기" : "결제완료");
    if (!isBank) order.paidAt = now();
    const member = order.member ? members()[order.member] : null;
    if (member) {
      if (order.couponId) { const c = member.coupons.find(c => c.id === order.couponId); if (c) { c.used = true; c.usedOrder = order.code; } }
      if (order.pointsUsed) { member.points -= order.pointsUsed; member.pointLog = [{amount: -order.pointsUsed, reason: `주문 ${order.code} 사용`, at: now()}, ...(member.pointLog || [])]; }
      saveMember(member);
    }
    stockOut(order);
    saveOrders([order, ...orders()]);
    cart.clear();
    updateCart();
    renderMemberBar();
    open(`<h2 id="dialogTitle">주문이 완료되었습니다 🎉</h2>
      <p>주문번호 <strong>${order.code}</strong></p>
      ${isBank ? `<div class="cs-call"><span>아래 계좌로 입금해 주세요 (시안에서는 1분 뒤 자동 입금 확인)</span><strong>${money(order.total)}</strong><small>${BANK}</small></div>` : `<p>${esc(order.method)}로 ${money(order.total)} 결제되었습니다.</p>`}
      <p class="note">주문/배송조회에서 주문번호와 이메일로 언제든 확인할 수 있어요. 시안에서는 ${STEP_MINUTES}분마다 배송 단계가 자동으로 진행됩니다.</p>
      <div class="actions"><button class="primary" data-mall="order" data-arg="${order.code}">주문 상세 보기</button><button data-mall="close-scroll">쇼핑 계속하기</button></div>`);
  }

  // ===================== 주문 단계·취소·반품·구매확정 =====================
  const FLOW = ["입금대기", "결제완료", "상품준비중", "배송중", "배송완료", "구매확정"];
  function syncOrders() {
    const list = orders();
    let changed = false;
    for (const order of list) {
      if (!order.auto) continue;
      const minutes = (Date.now() - new Date(order.history.at(-1).at)) / 60000;
      if (minutes < STEP_MINUTES) continue;
      const next = {입금대기: "결제완료", 결제완료: "상품준비중", 상품준비중: "배송중", 배송중: "배송완료"}[order.state];
      if (next) {
        setState(order, next, "자동 진행");
        if (next === "결제완료") order.paidAt = now();
        changed = true;
      }
    }
    if (changed) saveOrders(list);
    return list;
  }
  const getOrder = code => syncOrders().find(order => order.code === code);
  function updateOrder(code, change) {
    const list = orders();
    const order = list.find(o => o.code === code);
    if (!order) return null;
    change(order);
    saveOrders(list);
    return order;
  }

  function orderActions(order) {
    const buttons = [];
    if (["입금대기", "결제완료", "상품준비중"].includes(order.state)) buttons.push(`<button type="button" data-mall="cancel" data-arg="${order.code}">주문 취소</button>`);
    if (["배송중", "배송완료"].includes(order.state)) buttons.push(`<button type="button" data-mall="track" data-arg="${order.code}">배송 추적</button>`);
    if (order.state === "배송완료") {
      buttons.push(`<button type="button" class="primary" data-mall="confirm" data-arg="${order.code}">구매확정</button>`);
      buttons.push(`<button type="button" data-mall="return" data-arg="${order.code}">반품 요청</button>`);
    }
    if (order.state === "구매확정" && order.items.some(item => !item.reviewed)) buttons.push(`<button type="button" class="primary" data-mall="review" data-arg="${order.code}">리뷰 쓰기</button>`);
    return buttons.join("");
  }

  function showOrder(code) {
    const order = getOrder(code);
    if (!order) return flash("주문을 찾을 수 없습니다.");
    const stepIndex = FLOW.indexOf(order.state);
    const visibleFlow = order.method === "무통장입금" ? FLOW : FLOW.slice(1);
    open(`<h2 id="dialogTitle">주문 상세</h2>
      <p>주문번호 <strong>${esc(order.code)}</strong> · ${when(order.created)}</p>
      ${stepIndex >= 0 ? `<ol class="order-steps">${visibleFlow.map(label => `<li class="${FLOW.indexOf(label) <= stepIndex ? "done" : ""}">${label}</li>`).join("")}</ol>`
        : `<p class="state-badge">${esc(order.state)}</p>`}
      ${order.state === "입금대기" ? `<div class="cs-call"><span>입금하실 금액</span><strong>${money(order.total)}</strong><small>${BANK}</small></div>` : ""}
      ${order.tracking ? `<p>운송장 ${CARRIER} <strong>${esc(order.tracking)}</strong></p>` : ""}
      <ul class="cart-list compact">${order.items.map(item => `<li><img src="${imageUrl(item.image)}" alt=""><div><b>${esc(item.name)}</b><span>${money(item.price)} × ${item.quantity}${item.reviewed ? " · 리뷰 작성 완료" : ""}</span></div></li>`).join("")}</ul>
      <div class="summary">
        <div class="line"><span>상품 금액</span><strong>${money(order.goods)}</strong></div>
        <div class="line"><span>배송비</span><strong>${money(order.delivery)}</strong></div>
        ${order.couponAmount ? `<div class="line"><span>${esc(order.couponTitle)}</span><strong>-${money(order.couponAmount)}</strong></div>` : ""}
        ${order.pointsUsed ? `<div class="line"><span>적립금</span><strong>-${money(order.pointsUsed)}</strong></div>` : ""}
        <div class="line total"><span>${esc(order.method)}</span><strong>${money(order.total)}</strong></div>
      </div>
      <p class="muted">${esc(order.name)} · ${esc(order.phone)}<br>${esc(order.address)}<br>${esc(order.memo)}</p>
      ${order.reason ? `<p class="muted">사유: ${esc(order.reason)}</p>` : ""}
      <div class="actions">${orderActions(order)}</div>`);
  }

  function showTracking(code) {
    const order = getOrder(code);
    open(`<h2 id="dialogTitle">배송 추적</h2><p>${CARRIER} ${esc(order.tracking || "")}</p>
      <ol class="timeline">${[...order.history].reverse().map(h => `<li><b>${esc(h.state)}</b><small>${when(h.at)}</small>${h.note ? `<span>${esc(h.note)}</span>` : ""}</li>`).join("")}</ol>
      <button data-mall="order" data-arg="${order.code}">주문 상세로</button>`);
  }

  function refundBenefits(order, restoreCoupon) {
    if (!order.member) return;
    const member = members()[order.member];
    if (!member) return;
    if (restoreCoupon && order.couponId) { const c = member.coupons.find(c => c.id === order.couponId); if (c) { c.used = false; delete c.usedOrder; } }
    if (order.pointsUsed) addPoints(member, order.pointsUsed, `주문 ${order.code} ${restoreCoupon ? "취소" : "반품"} 환원`);
    else saveMember(member);
  }

  function showReasonForm(code, kind) {
    const isCancel = kind === "cancel";
    const reasons = isCancel ? ["단순 변심", "주문 실수(옵션·수량)", "배송 지연", "다른 상품으로 재주문"] : ["상품 불량·파손", "오배송", "사이즈·규격이 맞지 않음", "단순 변심 (왕복 배송비 부담)"];
    open(`<h2 id="dialogTitle">${isCancel ? "주문 취소" : "반품 요청"}</h2><form id="reasonForm">
      <label>사유 <select name="reason">${reasons.map(r => `<option>${r}</option>`).join("")}</select></label>
      <label>상세 내용 (선택) <textarea name="detail" rows="3"></textarea></label>
      <button class="primary">${isCancel ? "취소하기" : "반품 요청하기"}</button></form>`);
    panel.querySelector("#reasonForm").onsubmit = event => {
      event.preventDefault();
      const f = Object.fromEntries(new FormData(event.currentTarget));
      const order = updateOrder(code, o => {
        o.reason = f.reason + (f.detail ? " - " + f.detail : "");
        o.auto = false;
        setState(o, isCancel ? "취소완료" : "반품요청", o.reason);
      });
      if (isCancel) { refundBenefits(order, true); restoreStock(code, "주문 취소"); }
      renderMemberBar();
      showOrder(code);
      flash(isCancel ? "주문이 취소되었습니다. 결제 금액은 결제 수단으로 환불됩니다." : "반품 요청이 접수되었습니다. 회수 후 환불됩니다.");
    };
  }

  function confirmPurchase(code) {
    const order = updateOrder(code, o => { o.auto = false; o.confirmedAt = now(); setState(o, "구매확정"); });
    const member = order.member ? members()[order.member] : null;
    const earned = Math.floor(order.total * POINT_RATE / 10) * 10;
    if (member && earned) addPoints(member, earned, `주문 ${order.code} 구매확정`);
    renderMemberBar();
    showReviewForm(code, 0, member && earned ? `구매확정 완료! 적립금 ${money(earned)}이 지급되었습니다.` : "구매확정 완료!");
  }

  // ===================== 리뷰 =====================
  function resizePhoto(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const image = new Image();
        image.onerror = reject;
        image.onload = () => {
          const scale = Math.min(1, 640 / Math.max(image.width, image.height));
          const canvas = document.createElement("canvas");
          canvas.width = Math.round(image.width * scale);
          canvas.height = Math.round(image.height * scale);
          canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL("image/jpeg", 0.72));
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function showReviewForm(code, itemIndex = null, message = "") {
    const order = getOrder(code);
    const pending = order.items.map((item, index) => ({item, index})).filter(({item}) => !item.reviewed);
    if (!pending.length) return showOrder(code);
    const target = pending.find(p => p.index === itemIndex) || pending[0];
    open(`<h2 id="dialogTitle">리뷰 쓰기</h2>
      ${message ? `<p class="success">${esc(message)}</p>` : ""}
      <div class="cart-list compact"><li style="list-style:none"><img src="${imageUrl(target.item.image)}" alt=""><div><b>${esc(target.item.name)}</b><span>주문 ${esc(order.code)}</span></div></li></div>
      <form id="reviewForm">
        <fieldset class="star-input"><legend>상품은 만족하셨나요?</legend>
          ${[5, 4, 3, 2, 1].map(n => `<input type="radio" id="star${n}" name="rating" value="${n}" ${n === 5 ? "checked" : ""}><label for="star${n}" title="${n}점">★</label>`).join("")}</fieldset>
        <label>리뷰 내용 <textarea name="text" rows="4" minlength="10" required placeholder="착용감, 품질, 배송 등 다른 분들께 도움이 되는 내용을 10자 이상 남겨 주세요."></textarea></label>
        <label>사진 첨부 (선택, 포토 리뷰 ${money(PHOTO_REVIEW_POINT)} 적립) <input type="file" name="photo" accept="image/*"></label>
        <img id="photoPreview" class="photo-preview" alt="" hidden>
        <button class="primary wide">리뷰 등록 (${money(REVIEW_POINT)}~${money(PHOTO_REVIEW_POINT)} 적립)</button>
      </form>
      ${pending.length > 1 ? `<p class="note">이 주문에 리뷰를 쓸 상품이 ${pending.length}개 있어요.</p>` : ""}`);
    let photo = "";
    const form = panel.querySelector("#reviewForm");
    form.photo.onchange = async () => {
      const file = form.photo.files[0];
      if (!file) return;
      try {
        photo = await resizePhoto(file);
        const preview = panel.querySelector("#photoPreview");
        preview.src = photo;
        preview.hidden = false;
      } catch { flash("사진을 읽지 못했습니다. 다른 사진을 골라 주세요."); }
    };
    form.onsubmit = event => {
      event.preventDefault();
      const f = new FormData(form);
      const member = order.member ? members()[order.member] : null;
      const review = {id: uid("R"), productId: target.item.id, productName: target.item.name, orderCode: order.code, email: order.email,
        name: member?.name || order.name, rating: Number(f.get("rating")), text: String(f.get("text")).trim(), photo, at: now()};
      if (!store.set("hs-reviews", [review, ...reviews()])) return;
      updateOrder(code, o => { o.items[target.index].reviewed = true; });
      const earned = photo ? PHOTO_REVIEW_POINT : REVIEW_POINT;
      if (member) addPoints(member, earned, `${photo ? "포토" : ""}리뷰 작성 (${target.item.name})`);
      renderMemberBar();
      renderCatalog();
      const left = getOrder(code).items.some(item => !item.reviewed);
      open(`<h2 id="dialogTitle">리뷰가 등록되었습니다 ⭐</h2>
        ${member ? `<p>적립금 <strong>${money(earned)}</strong>이 지급되었습니다.</p>` : `<p>회원이 아니라 적립금은 지급되지 않았어요.</p>`}
        <p>등록한 리뷰는 상품 상세 화면의 리뷰 목록에 바로 보입니다.</p>
        <div class="actions"><button class="primary" data-mall="product" data-arg="${target.item.id}">상품 리뷰 보기</button>
        ${left ? `<button data-mall="review" data-arg="${code}">다음 상품 리뷰 쓰기</button>` : ""}</div>`);
    };
  }

  function editReview(id) {
    const review = reviews().find(r => r.id === id);
    if (!review) return;
    open(`<h2 id="dialogTitle">리뷰 수정</h2><p>${esc(review.productName)}</p><form id="editReview">
      <fieldset class="star-input"><legend>별점</legend>${[5, 4, 3, 2, 1].map(n => `<input type="radio" id="estar${n}" name="rating" value="${n}" ${n === review.rating ? "checked" : ""}><label for="estar${n}">★</label>`).join("")}</fieldset>
      <label>내용 <textarea name="text" rows="4" minlength="10" required>${esc(review.text)}</textarea></label>
      <div class="actions"><button class="primary">수정</button><button type="button" data-mall="delete-review" data-arg="${review.id}">삭제</button></div></form>`);
    panel.querySelector("#editReview").onsubmit = event => {
      event.preventDefault();
      const f = new FormData(event.currentTarget);
      store.set("hs-reviews", reviews().map(r => r.id === id ? {...r, rating: Number(f.get("rating")), text: String(f.get("text")).trim(), edited: now()} : r));
      renderCatalog();
      showMyPage("reviews");
    };
  }

  const reviewStats = productId => {
    const list = reviews().filter(r => r.productId === productId);
    const average = list.length ? list.reduce((s, r) => s + r.rating, 0) / list.length : 0;
    return {list, average};
  };

  // ===================== 상품 문의 (Q&A) =====================
  function showQuestionForm(productId = "", kind = "문의") {
    const product = productId ? find(productId) : null;
    const member = me();
    open(`<h2 id="dialogTitle">${kind === "견적" ? "대량 견적 요청" : "상품 문의"}</h2>
      ${product ? `<p>${esc(product.name)}</p>` : ""}
      <form id="qnaForm">
        <label>문의 유형 <select name="type">${(kind === "견적" ? ["대량 견적"] : ["상품", "배송", "교환·반품", "기타"]).map(t => `<option>${t}</option>`).join("")}</select></label>
        <label>이름 <input type="text" name="name" value="${esc(member?.name || "")}" required></label>
        <label>이메일 (답변 확인용) <input type="email" name="email" value="${esc(member?.email || "")}" required></label>
        ${kind === "견적" ? `<label>수량 <input type="number" name="quantity" min="1" required></label><label>희망 납기 <input type="date" name="due"></label>` : ""}
        <label>제목 <input type="text" name="title" required maxlength="60"></label>
        <label>내용 <textarea name="text" rows="4" required></textarea></label>
        <label class="check"><input type="checkbox" name="secret" ${kind === "견적" ? "checked" : ""}> 비밀글로 문의하기</label>
        <button class="primary wide">문의 등록</button></form>`);
    panel.querySelector("#qnaForm").onsubmit = event => {
      event.preventDefault();
      const f = Object.fromEntries(new FormData(event.currentTarget));
      const extra = kind === "견적" ? `\n\n수량: ${f.quantity}개${f.due ? `\n희망 납기: ${f.due}` : ""}` : "";
      const qna = {id: uid("Q"), productId, productName: product?.name || "", type: f.type, name: f.name.trim(), email: f.email.trim().toLowerCase(),
        title: f.title.trim(), text: f.text.trim() + extra, secret: !!f.secret, at: now(), reply: ""};
      store.set("hs-qna", [qna, ...qnas()]);
      open(`<h2 id="dialogTitle">문의가 등록되었습니다</h2><p>접수 번호 <strong>${qna.id}</strong></p>
        <p>답변이 등록되면 마이페이지 또는 고객센터의 ‘문의 답변 확인’에서 볼 수 있어요.</p>
        ${productId ? `<button class="primary" data-mall="product" data-arg="${productId}">상품으로 돌아가기</button>` : ""}`);
    };
  }

  function showQnaLookup() {
    const member = me();
    if (member) return showMyPage("qna");
    open(`<h2 id="dialogTitle">문의 답변 확인</h2><form id="qnaLookup"><label>이메일 <input type="email" name="email" required></label><button class="primary">확인</button></form><div id="qnaResult"></div>`);
    panel.querySelector("#qnaLookup").onsubmit = event => {
      event.preventDefault();
      const email = new FormData(event.currentTarget).get("email").trim().toLowerCase();
      panel.querySelector("#qnaResult").innerHTML = qnaList(qnas().filter(q => q.email === email), true) || "<p>문의 내역이 없습니다.</p>";
    };
  }

  const qnaList = (list, owner) => list.map(q => `<details class="qna"><summary><span class="qna-state ${q.reply ? "done" : ""}">${q.reply ? "답변완료" : "답변대기"}</span>
      ${q.secret && !owner ? "🔒 비밀글입니다" : esc(q.title)}<small>${mask(q.name)} · ${day(q.at)}</small></summary>
      ${q.secret && !owner ? "<p>작성자만 볼 수 있습니다.</p>" : `${q.productName ? `<p class="muted">${esc(q.productName)}</p>` : ""}<p>${esc(q.text)}</p>${q.reply ? `<p class="answer"><b>현장상점 답변</b>${esc(q.reply)}</p>` : ""}`}</details>`).join("");

  // ===================== 상품 상세에 리뷰·문의 붙이기 =====================
  const baseShowProduct = showProduct;
  showProduct = function (product) {
    baseShowProduct(product);
    if (!product) return;
    const {list, average} = reviewStats(product.id);
    const questions = qnas().filter(q => q.productId === product.id);
    const detail = panel.querySelector(".detail");
    if (detail && list.length) detail.querySelector("p")?.insertAdjacentHTML("beforebegin", `<p class="rating-line">${stars(Math.round(average))} <b>${average.toFixed(1)}</b> <small>(리뷰 ${list.length})</small></p>`);
    panel.insertAdjacentHTML("beforeend", `<div class="product-tabs">
      <div class="tab-buttons" role="tablist"><button type="button" role="tab" aria-selected="true" data-tab="reviews">리뷰 ${list.length}</button><button type="button" role="tab" aria-selected="false" data-tab="qna">상품 문의 ${questions.length}</button></div>
      <section data-panel="reviews">${list.length ? `<div class="review-summary"><strong>${average.toFixed(1)}</strong>${stars(Math.round(average))}<small>${list.length}개 리뷰 · 포토 ${list.filter(r => r.photo).length}</small></div>
        ${list.map(r => `<article class="review"><div>${stars(r.rating)} <small>${mask(r.name)} · ${day(r.at)}${r.edited ? " (수정됨)" : ""}</small></div>
          <p>${esc(r.text)}</p>${r.photo ? `<img src="${r.photo}" alt="구매자 사진" loading="lazy">` : ""}</article>`).join("")}`
        : `<p class="muted">아직 리뷰가 없습니다. 구매 후 구매확정을 누르면 바로 리뷰를 쓸 수 있어요.</p>`}</section>
      <section data-panel="qna" hidden><button type="button" class="primary" data-mall="ask" data-arg="${product.id}">상품 문의하기</button>
        ${qnaList(questions, false) || '<p class="muted">등록된 문의가 없습니다.</p>'}</section></div>`);
    panel.querySelector(".product-tabs").onclick = event => {
      const tab = event.target.closest("[data-tab]");
      if (!tab) return;
      for (const b of panel.querySelectorAll("[data-tab]")) b.setAttribute("aria-selected", String(b === tab));
      for (const s of panel.querySelectorAll("[data-panel]")) s.hidden = s.dataset.panel !== tab.dataset.tab;
    };
    // 재고 표시와 담기 제한
    const add = panel.querySelector("#add");
    const left = stockOf(product.id);
    if (left !== null) {
      panel.querySelector(".detail .price, .detail .deal-price")?.insertAdjacentHTML("afterend",
        `<p class="stock-line ${left <= 0 ? "out" : left <= LOW_STOCK ? "low" : ""}">${left <= 0 ? "품절 · 재입고 예정" : left <= LOW_STOCK ? `품절 임박! 재고 ${left}개` : `재고 ${left}개`}</p>`);
    }
    if (add) {
      if (left !== null && left <= 0) for (const button of add.querySelectorAll("button")) button.disabled = true;
      add.onsubmit = event => {
        event.preventDefault();
        const quantity = Number(new FormData(add).get("quantity")) || 1;
        if ((cart.get(product.id) || 0) + quantity > available(product.id)) return flash(`재고가 ${Math.max(0, available(product.id))}개 남아 있어요.`);
        cart.set(product.id, (cart.get(product.id) || 0) + quantity);
        updateCart();
        flash(`${product.name} ${quantity}개를 담았습니다.`);
      };
    }
    // 바로 구매 버튼
    if (add && !add.querySelector("[data-buy-now]")) {
      add.insertAdjacentHTML("beforeend", ' <button type="button" class="primary" data-buy-now>바로 구매</button>');
      if (left !== null && left <= 0) add.querySelector("[data-buy-now]").disabled = true;
      add.querySelector("[data-buy-now]").onclick = () => {
        const quantity = Number(new FormData(add).get("quantity")) || 1;
        if ((cart.get(product.id) || 0) + quantity > available(product.id)) return flash(`재고가 ${Math.max(0, available(product.id))}개 남아 있어요.`);
        cart.set(product.id, (cart.get(product.id) || 0) + quantity);
        updateCart();
        showCheckout();
      };
    }
  };

  // 상품 목록 카드에 별점 표시
  const baseRenderCatalog = renderCatalog;
  renderCatalog = function () {
    applyStock();
    baseRenderCatalog();
    markSoldOut();
    for (const button of document.querySelectorAll("#products [data-product]")) {
      const {list, average} = reviewStats(button.dataset.product);
      if (list.length) button.closest(".card")?.querySelector("h3")?.insertAdjacentHTML("afterend", `<p class="rating-line">${stars(Math.round(average))} <small>${average.toFixed(1)} (${list.length})</small></p>`);
    }
  };

  // ===================== 주문/배송조회 =====================
  function showOrders() {
    const member = me();
    if (member) return showMyPage("orders");
    open(`<h2 id="dialogTitle">비회원 주문/배송조회</h2>
      <form id="lookupForm"><label>주문번호 <input type="text" name="code" autocomplete="off" required placeholder="HS로 시작하는 번호"></label>
        <label>주문할 때 입력한 이메일 <input type="email" name="email" required></label><button class="primary wide">조회</button></form>
      <p class="note">회원이라면 <button type="button" data-mall="login">로그인</button> 후 마이페이지에서 모든 주문을 볼 수 있어요.</p>`);
    panel.querySelector("#lookupForm").onsubmit = async event => {
      event.preventDefault();
      const f = Object.fromEntries(new FormData(event.currentTarget));
      const order = syncOrders().find(o => o.code === f.code.trim().toUpperCase() && o.email === f.email.trim().toLowerCase());
      if (order) return showOrder(order.code);
      if (serverAvailable) { try { return renderOrder(await request("/api/orders/lookup", f), f); } catch {} }
      flash("주문 정보를 찾을 수 없습니다. 주문번호와 이메일을 확인해 주세요.");
    };
  }

  // ===================== 마이페이지 =====================
  function showMyPage(tab = "orders") {
    const member = me();
    if (!member) return showLogin(() => showMyPage(tab));
    const myOrders = syncOrders().filter(o => o.member === member.email || o.email === member.email);
    const myReviews = reviews().filter(r => r.email === member.email);
    const myQna = qnas().filter(q => q.email === member.email);
    const reviewable = myOrders.flatMap(o => o.state === "구매확정" ? o.items.filter(i => !i.reviewed).map(i => ({o, i})) : []);
    const tabs = {orders: `주문내역 ${myOrders.length}`, coupons: `쿠폰 ${member.coupons.filter(c => !c.used).length}`, points: "적립금", reviews: `리뷰 ${myReviews.length}`, qna: `문의 ${myQna.length}`, profile: "회원정보"};
    const body = {
      orders: () => myOrders.length ? myOrders.map(o => `<article class="order-card"><div class="line"><b>${day(o.created)} · ${esc(o.code)}</b><span class="state-badge">${esc(o.state)}</span></div>
          <p>${esc(o.items[0].name)}${o.items.length > 1 ? ` 외 ${o.items.length - 1}건` : ""} · ${money(o.total)}</p>
          <div class="actions"><button type="button" data-mall="order" data-arg="${o.code}">주문 상세</button>${orderActions(o)}</div></article>`).join("") : "<p>주문 내역이 없습니다.</p>",
      coupons: () => member.coupons.map(c => `<div class="coupon-ticket ${c.used ? "used" : ""}"><span>${esc(c.title)}<br><small>${money(c.min)} 이상 구매 시${c.used ? ` · 사용 완료 (${esc(c.usedOrder || "")})` : ""}</small></span><strong>${money(c.amount)}</strong></div>`).join(""),
      points: () => `<div class="cs-call"><span>사용 가능 적립금</span><strong>${money(member.points || 0)}</strong><small>구매확정 ${POINT_RATE * 100}% · 리뷰 ${money(REVIEW_POINT)} · 포토리뷰 ${money(PHOTO_REVIEW_POINT)} 적립</small></div>
        ${(member.pointLog || []).map(p => `<div class="line"><span>${esc(p.reason)}<br><small class="muted">${when(p.at)}</small></span><strong style="color:${p.amount < 0 ? "#e5162b" : "#16663d"}">${p.amount > 0 ? "+" : ""}${money(p.amount)}</strong></div>`).join("") || "<p>적립 내역이 없습니다.</p>"}`,
      reviews: () => `${reviewable.length ? `<h3>작성 가능한 리뷰 ${reviewable.length}</h3>${reviewable.map(({o, i}) => `<div class="line"><span>${esc(i.name)}</span><button type="button" class="primary" data-mall="review" data-arg="${o.code}" data-item="${o.items.indexOf(i)}">리뷰 쓰기</button></div>`).join("")}` : `<p class="note">배송완료 후 구매확정을 누르면 바로 리뷰를 쓸 수 있어요.</p>`}
        <h3>내가 쓴 리뷰</h3>${myReviews.map(r => `<article class="review"><div>${stars(r.rating)} <small>${esc(r.productName)} · ${day(r.at)}</small></div><p>${esc(r.text)}</p>${r.photo ? `<img src="${r.photo}" alt="">` : ""}<button type="button" data-mall="edit-review" data-arg="${r.id}">수정·삭제</button></article>`).join("") || "<p>작성한 리뷰가 없습니다.</p>"}`,
      qna: () => `<button type="button" class="primary" data-mall="ask">1:1 문의하기</button>${qnaList(myQna, true) || "<p>문의 내역이 없습니다.</p>"}`,
      profile: () => `<form id="profileForm"><label>이름 <input type="text" name="name" value="${esc(member.name)}" required></label>
          <label>휴대폰 <input type="tel" name="phone" value="${esc(member.phone || "")}"></label>
          <label>기본 배송지 <input type="text" name="address" value="${esc(member.address || "")}"></label>
          <label class="check"><input type="checkbox" name="marketing" ${member.marketing ? "checked" : ""}> 할인·이벤트 소식 받기</label>
          <p class="muted">아이디 ${esc(member.email)} · 가입일 ${day(member.joined)}</p>
          <div class="actions"><button class="primary">저장</button><button type="button" data-mall="withdraw">회원 탈퇴</button></div></form>`
    };
    open(`<h2 id="dialogTitle">마이페이지</h2><p><strong>${esc(member.name)}</strong>님 · 적립금 ${money(member.points || 0)}</p>
      <div class="tab-buttons wrap">${Object.entries(tabs).map(([key, label]) => `<button type="button" data-mall="mypage" data-arg="${key}" aria-selected="${key === tab}">${label}</button>`).join("")}</div>
      <div class="mypage-body">${body[tab]()}</div>`);
    const profile = panel.querySelector("#profileForm");
    if (profile) profile.onsubmit = event => {
      event.preventDefault();
      const f = Object.fromEntries(new FormData(profile));
      Object.assign(member, {name: f.name.trim(), phone: f.phone.trim(), address: f.address.trim(), marketing: !!f.marketing});
      saveMember(member);
      renderMemberBar();
      flash("회원정보가 저장되었습니다.");
    };
  }

  // ===================== 공지사항·고객센터 =====================
  const notices = [
    {pin: true, date: "2026-12-14", title: "[이벤트] 12월 특가·땡처리·원가처분 최대 50% 할인", body: "연말을 맞아 겨울 현장 필수품과 재고 상품을 반값에 드립니다.\n· 12월 특가: 12월 31일까지\n· 땡처리: 12월 20일까지 (수량 소진 시 조기 종료)\n· 원가처분: 12월 24일까지"},
    {pin: true, date: "2026-12-10", title: "[혜택] 신규 회원 10,000원 쿠폰 · 리뷰 적립금", body: "회원가입만 하면 10,000원 할인 쿠폰을 바로 드립니다 (3만원 이상 구매 시).\n구매확정 시 결제금액의 1%, 리뷰 500원, 포토리뷰 1,000원이 적립됩니다."},
    {pin: false, date: "2026-12-08", title: "연말연시 배송 및 고객센터 휴무 안내", body: "12월 31일(목) ~ 1월 1일(금)은 택배사 휴무로 출고가 없습니다.\n12월 30일 오후 2시 이전 결제 건까지 연내 출고됩니다."},
    {pin: false, date: "2026-12-01", title: "5만원 이상 구매 시 무료배송", body: "상품 금액 합계 5만원 이상이면 배송비가 무료입니다."},
    {pin: false, date: "2026-11-28", title: "동절기 제설함·방한용품 입고 안내", body: "제설함(250L·400L), 핫팩, 방한 귀마개, 넥워머 등 겨울 현장용품이 입고되었습니다."}
  ];
  function showNotices() {
    open(`<h2 id="dialogTitle">공지사항</h2><ul class="notice-list">${notices.map((n, i) => `<li><details ${i === 0 ? "open" : ""}>
      <summary><span>${n.pin ? '<b class="pin">공지</b>' : ""}${esc(n.title)}</span><small>${n.date}</small></summary><p>${esc(n.body)}</p></details></li>`).join("")}</ul>`);
  }
  const faqs = [
    ["배송은 얼마나 걸리나요?", "오후 2시 이전 결제 시 당일 출고되며 보통 1~2일 안에 받으실 수 있습니다. 대형 상품은 2~4일 걸릴 수 있어요."],
    ["구매확정은 왜 해야 하나요?", "배송완료 후 구매확정을 누르면 결제금액의 1%가 적립되고 바로 리뷰를 쓸 수 있습니다. 배송완료 7일 후에는 자동으로 확정됩니다."],
    ["주문 취소는 언제까지 되나요?", "상품준비중 단계까지는 마이페이지에서 바로 취소할 수 있고, 쿠폰과 적립금도 돌려드립니다. 배송이 시작되면 반품으로 진행됩니다."],
    ["교환·반품은 어떻게 하나요?", "배송완료 후 마이페이지 주문 상세에서 반품 요청을 눌러 주세요. 사용한 보호구는 위생상 반품이 어렵습니다."],
    ["세금계산서 발행이 되나요?", "사업자 주문은 1:1 문의에 사업자등록번호를 남겨 주시면 발행해 드립니다."]
  ];
  function showCustomerCenter() {
    open(`<h2 id="dialogTitle">고객센터</h2>
      <div class="cs-call"><span>상담 전화 (시안용 번호)</span><strong>02-000-0000</strong><small>평일 09:00~18:00 · 점심 12:00~13:00 · 주말·공휴일 휴무</small></div>
      <div class="actions"><button type="button" data-mall="ask">1:1 문의하기</button><button type="button" data-mall="qna-lookup">문의 답변 확인</button><button type="button" data-mall="orders">주문/배송조회</button><button type="button" data-mall="notice">공지사항</button></div>
      <h3>자주 묻는 질문</h3><ul class="notice-list">${faqs.map(([q, a]) => `<li><details><summary><span>Q. ${esc(q)}</span></summary><p>${esc(a)}</p></details></li>`).join("")}</ul>`);
  }

  // ===================== 관리자 (시안) =====================
  const ADMIN_STATES = ["입금대기", "결제완료", "상품준비중", "배송중", "배송완료", "구매확정", "취소완료", "반품요청", "반품완료"];
  function showAdmin(tab = "dashboard") {
    const list = syncOrders();
    const allReviews = reviews();
    const allQna = qnas();
    const paid = list.filter(o => !["입금대기", "취소완료", "반품완료"].includes(o.state));
    const today = new Date().toDateString();
    const todo = {입금확인: list.filter(o => o.state === "입금대기").length, 발송대기: list.filter(o => ["결제완료", "상품준비중"].includes(o.state)).length,
      반품요청: list.filter(o => o.state === "반품요청").length, 미답변문의: allQna.filter(q => !q.reply).length};
    const map = stockMap();
    const managed = products.filter(p => p.id in map);
    const soldOut = managed.filter(p => map[p.id] <= 0);
    const low = managed.filter(p => map[p.id] > 0 && map[p.id] <= LOW_STOCK);
    const tabs = {dashboard: "대시보드", stock: `재고 ${managed.length}/${products.length}`, stocklog: "입출고 내역", orders: `주문 ${list.length}`, qna: `문의 ${allQna.length}`, reviews: `리뷰 ${allReviews.length}`, members: `회원 ${Object.keys(members()).length}`};
    const body = {
      dashboard: () => `<div class="admin-stats">
          <div><small>오늘 매출</small><strong>${money(paid.filter(o => new Date(o.created).toDateString() === today).reduce((s, o) => s + o.total, 0))}</strong></div>
          <div><small>누적 매출</small><strong>${money(paid.reduce((s, o) => s + o.total, 0))}</strong></div>
          ${Object.entries(todo).map(([k, v]) => `<div class="${v ? "alert" : ""}"><small>${k}</small><strong>${v}건</strong></div>`).join("")}
          <div class="${soldOut.length ? "alert" : ""}"><small>품절 상품</small><strong>${soldOut.length}개</strong></div>
          <div class="${low.length ? "alert" : ""}"><small>재고 부족 (${LOW_STOCK}개 이하)</small><strong>${low.length}개</strong></div></div>
          ${soldOut.length + low.length ? `<h3>확인이 필요한 재고</h3>${[...soldOut, ...low].map(p => `<div class="line"><span>${esc(p.name)}</span><strong>${map[p.id] <= 0 ? "품절" : map[p.id] + "개"}</strong></div>`).join("")}` : ""}
          <p class="note">주문 탭에서 입금 확인, 송장 입력, 상태 변경, 반품 승인을 할 수 있어요.</p>`,
      orders: () => list.map(o => `<article class="order-card"><div class="line"><b>${esc(o.code)} · ${esc(o.name)}</b><span class="state-badge">${esc(o.state)}</span></div>
          <p>${esc(o.items.map(i => `${i.name} × ${i.quantity}`).join(", "))}<br><small class="muted">${when(o.created)} · ${esc(o.method)} · ${money(o.total)}${o.reason ? ` · 사유: ${esc(o.reason)}` : ""}</small></p>
          <form class="admin-order" data-code="${o.code}"><select name="state">${ADMIN_STATES.map(s => `<option ${s === o.state ? "selected" : ""}>${s}</option>`).join("")}</select>
            <input name="tracking" placeholder="송장번호" value="${esc(o.tracking || "")}"><button class="primary">저장</button>
            ${o.state === "입금대기" ? `<button type="button" data-mall="admin-paid" data-arg="${o.code}">입금 확인</button>` : ""}
            ${o.state === "반품요청" ? `<button type="button" data-mall="admin-return" data-arg="${o.code}">반품 승인·환불</button>` : ""}</form></article>`).join("") || "<p>주문이 없습니다.</p>",
      qna: () => allQna.map(q => `<article class="order-card"><div class="line"><b>[${esc(q.type)}] ${esc(q.title)}</b><span class="state-badge">${q.reply ? "답변완료" : "답변대기"}</span></div>
          <p>${esc(q.text)}<br><small class="muted">${esc(q.name)} · ${esc(q.email)} · ${when(q.at)}${q.productName ? ` · ${esc(q.productName)}` : ""}</small></p>
          <form class="admin-reply" data-id="${q.id}"><textarea name="reply" rows="2" placeholder="답변 입력">${esc(q.reply)}</textarea><button class="primary">답변 저장</button></form></article>`).join("") || "<p>문의가 없습니다.</p>",
      reviews: () => allReviews.map(r => `<article class="review">${stars(r.rating)} <small>${esc(r.productName)} · ${esc(r.name)} · ${day(r.at)}</small><p>${esc(r.text)}</p>${r.photo ? `<img src="${r.photo}" alt="">` : ""}
          <button type="button" data-mall="admin-hide-review" data-arg="${r.id}">리뷰 숨기기(삭제)</button></article>`).join("") || "<p>리뷰가 없습니다.</p>",
      stock: () => `<p class="note">수입·입고한 수량을 등록하면 판매될 때 자동으로 빠지고, 주문 취소·반품 완료 때 자동으로 다시 들어옵니다. 등록하지 않은 상품은 ‘미관리’로 제한 없이 판매돼요.</p>
          <input type="search" id="stockSearch" placeholder="상품명 검색" class="stock-search">
          <div class="stock-table">${products.map(p => {
            const qty = p.id in map ? map[p.id] : null;
            const sold = stockLog().filter(l => l.productId === p.id && l.reason === "판매").reduce((s, l) => s - l.change, 0);
            return `<form class="stock-row" data-id="${p.id}" data-name="${esc(p.name)}">
              <span class="name">${esc(p.name)}<small>${qty === null ? "미관리" : `판매 누적 ${sold}개`}</small></span>
              <b class="stock-qty ${qty === null ? "" : qty <= 0 ? "out" : qty <= LOW_STOCK ? "low" : ""}">${qty === null ? "–" : qty}</b>
              <input type="number" name="amount" min="0" placeholder="수량" aria-label="${esc(p.name)} 입고 수량">
              <button class="primary" name="mode" value="in">입고</button>
              <button name="mode" value="set" title="실제 재고 수량으로 맞추기">재고 수정</button></form>`;
          }).join("")}</div>`,
      stocklog: () => `<div class="stock-log">${stockLog().slice(0, 150).map(l => `<div class="line"><span><b>${esc(l.reason)}</b> · ${esc(l.name)}<br><small class="muted">${when(l.at)}${l.ref ? ` · ${esc(l.ref)}` : ""}</small></span>
          <strong style="color:${l.change < 0 ? "#e5162b" : "#16663d"}">${l.change > 0 ? "+" : ""}${l.change} → ${l.after}</strong></div>`).join("") || "<p>입출고 내역이 없습니다.</p>"}</div>`,
      members: () => Object.values(members()).map(m => `<div class="line"><span>${esc(m.name)} · ${esc(m.email)}<br><small class="muted">가입 ${day(m.joined)} · 적립금 ${money(m.points || 0)}</small></span></div>`).join("") || "<p>회원이 없습니다.</p>"
    };
    open(`<h2 id="dialogTitle">쇼핑몰 관리자</h2><p class="note">시안용 관리자 화면입니다. 실제 서비스에서는 관리자 로그인 뒤에만 열립니다.</p>
      <div class="tab-buttons wrap">${Object.entries(tabs).map(([key, label]) => `<button type="button" data-mall="admin" data-arg="${key}" aria-selected="${key === tab}">${label}</button>`).join("")}
        <button type="button" data-mall="admin-reset">시안 데이터 초기화</button></div>
      <div class="mypage-body">${body[tab]()}</div>`);
    for (const form of panel.querySelectorAll(".admin-order")) form.onsubmit = event => {
      event.preventDefault();
      const f = Object.fromEntries(new FormData(form));
      updateOrder(form.dataset.code, o => {
        o.auto = false;
        if (f.tracking.trim()) o.tracking = f.tracking.trim();
        if (f.state !== o.state) { setState(o, f.state, "관리자 변경"); if (f.state === "결제완료") o.paidAt = now(); }
      });
      if (f.state === "취소완료") restoreStock(form.dataset.code, "주문 취소");
      if (f.state === "반품완료") restoreStock(form.dataset.code, "반품 입고");
      showAdmin("orders");
      flash("주문이 저장되었습니다.");
    };
    const stockSearch = panel.querySelector("#stockSearch");
    if (stockSearch) stockSearch.oninput = () => {
      const q = stockSearch.value.trim().toLowerCase();
      for (const row of panel.querySelectorAll(".stock-row")) row.hidden = q && !row.dataset.name.toLowerCase().includes(q);
    };
    for (const form of panel.querySelectorAll(".stock-row")) form.onsubmit = event => {
      event.preventDefault();
      const mode = event.submitter?.value || "in";
      const amount = Math.floor(Number(new FormData(form).get("amount")));
      if (!(amount >= (mode === "set" ? 0 : 1))) return flash("수량을 입력해 주세요.");
      if (mode === "in") writeStock(form.dataset.id, amount, "입고");
      else writeStock(form.dataset.id, 0, "재고 수정(실사)", "", amount);
      const scroll = panel.closest("dialog").scrollTop;
      showAdmin("stock");
      panel.closest("dialog").scrollTop = scroll;
      if (stockSearch?.value) { const box = panel.querySelector("#stockSearch"); box.value = stockSearch.value; box.oninput(); }
      flash(`${form.dataset.name}: ${mode === "in" ? `${amount}개 입고` : `재고 ${amount}개로 수정`} 완료`);
      renderCatalog();
    };
    for (const form of panel.querySelectorAll(".admin-reply")) form.onsubmit = event => {
      event.preventDefault();
      const reply = new FormData(form).get("reply").trim();
      store.set("hs-qna", qnas().map(q => q.id === form.dataset.id ? {...q, reply, repliedAt: now()} : q));
      showAdmin("qna");
      flash("답변이 저장되었습니다.");
    };
  }

  // ===================== 버튼 연결 =====================
  const handlers = {
    signup: showSignup, login: () => showLogin(), "login-checkout": () => showLogin(showCheckout),
    logout: () => { store.set("hs-session", ""); renderMemberBar(); },
    mypage: arg => showMyPage(arg || "orders"), orders: showOrders, notice: showNotices, cs: showCustomerCenter,
    "close-scroll": () => { dialog.close(); setTimeout(() => document.querySelector("#promoArea")?.scrollIntoView({behavior: "smooth"}), 50); },
    qty: (id, el) => {
      const q = (cart.get(id) || 0) + Number(el.dataset.step);
      if (q > available(id)) { showMallCart(); return flash(`재고가 ${available(id)}개 남아 있어요.`); }
      if (q <= 0) cart.delete(id); else cart.set(id, Math.min(q, 999));
      updateCart(); showMallCart();
    },
    remove: id => { cart.delete(id); updateCart(); showMallCart(); },
    checkout: showCheckout,
    "use-all-points": () => { const input = panel.querySelector("[name=points]"); input.value = input.max; input.dispatchEvent(new Event("input", {bubbles: true})); },
    order: showOrder, track: showTracking, cancel: code => showReasonForm(code, "cancel"), return: code => showReasonForm(code, "return"),
    confirm: confirmPurchase, review: (code, el) => showReviewForm(code, el.dataset.item !== undefined ? Number(el.dataset.item) : null),
    "edit-review": editReview,
    "delete-review": id => { store.set("hs-reviews", reviews().filter(r => r.id !== id)); renderCatalog(); showMyPage("reviews"); },
    product: id => showProduct(find(id)), ask: id => showQuestionForm(id || ""), "qna-lookup": showQnaLookup,
    withdraw: () => {
      const member = me();
      if (!member || !confirmInline()) return;
      const all = members(); delete all[member.email]; store.set("hs-members", all); store.set("hs-session", "");
      renderMemberBar(); dialog.close();
    },
    admin: arg => showAdmin(arg || "dashboard"),
    "admin-paid": code => { updateOrder(code, o => { o.auto = false; o.paidAt = now(); setState(o, "결제완료", "입금 확인"); }); showAdmin("orders"); },
    "admin-return": code => { const o = updateOrder(code, o => { setState(o, "반품완료", "반품 승인·환불"); }); refundBenefits(o, false); restoreStock(code, "반품 입고"); renderMemberBar(); showAdmin("orders"); },
    "admin-hide-review": id => { store.set("hs-reviews", reviews().filter(r => r.id !== id)); renderCatalog(); showAdmin("reviews"); },
    "admin-reset": () => {
      for (const key of ["hs-orders", "hs-reviews", "hs-qna", "hs-members", "hs-session", "hs-stock", "hs-stock-log"]) localStorage.removeItem(key);
      location.reload();
    }
  };
  // 탈퇴는 한 번 더 누르게 해서 실수를 막음
  let withdrawArmed = 0;
  function confirmInline() {
    if (Date.now() - withdrawArmed < 4000) return true;
    withdrawArmed = Date.now();
    flash("정말 탈퇴하려면 4초 안에 ‘회원 탈퇴’를 한 번 더 눌러 주세요. 주문 내역은 남습니다.");
    return false;
  }

  document.body.addEventListener("click", event => {
    const el = event.target.closest("[data-mall]");
    if (!el) return;
    event.preventDefault();
    handlers[el.dataset.mall]?.(el.dataset.arg, el);
  });

  // 기존 메뉴·버튼을 이 기능으로 연결 (서버가 있을 때는 기존 서버 기능 유지)
  const server = {...actions};
  actions.lookup = () => serverAvailable ? server.lookup() : showOrders();
  actions.question = () => serverAvailable ? server.question() : showQuestionForm("");
  actions.review = () => serverAvailable ? server.review() : (me() ? showMyPage("reviews") : showOrders());
  actions.inquiry = () => serverAvailable ? server.inquiry() : showQnaLookup();
  actions.admin = () => serverAvailable ? server.admin() : showAdmin();
  const serverQuote = showQuote;
  showQuote = product => serverAvailable ? serverQuote(product) : showQuestionForm(product.id, "견적");
  const serverCart = showCart;
  showCart = () => serverAvailable ? serverCart() : showMallCart();
  cartButton.onclick = () => showCart();

  // 신규 가입 리본 버튼
  for (const button of document.querySelectorAll('[data-member="signup"]')) button.dataset.mall = "signup";

  // 첫 방문(비회원)에게 신규가입 쿠폰 안내 — 휴대폰에서도 바로 보이도록
  function couponPopup() {
    if (me() || store.get("hs-popup-hide", "") === new Date().toDateString()) return;
    document.body.insertAdjacentHTML("beforeend", `<aside class="coupon-popup" id="couponPopup" aria-label="신규가입 쿠폰 안내">
      <div class="coupon-ticket"><span>🎁 신규 가입 즉시 지급<br><small>3만원 이상 구매 시 사용</small></span><strong>${money(SIGNUP_COUPON)}</strong></div>
      <div class="body"><p>지금 가입하면 <b>${money(SIGNUP_COUPON)} 할인 쿠폰</b>을 바로 드려요.</p>
        <button type="button" class="primary" data-mall="popup-signup">쿠폰 받고 가입하기</button>
        <div class="later"><button type="button" data-mall="popup-today">오늘 하루 보지 않기</button><button type="button" data-mall="popup-close">닫기</button></div></div></aside>`);
  }
  handlers["popup-close"] = () => document.querySelector("#couponPopup")?.remove();
  handlers["popup-today"] = () => { store.set("hs-popup-hide", new Date().toDateString()); handlers["popup-close"](); };
  handlers["popup-signup"] = () => { handlers["popup-close"](); showSignup(); };
  const baseRender = renderMemberBar;
  renderMemberBar = function () { baseRender(); if (me()) handlers["popup-close"](); };
  const introBox = document.querySelector("#intro");
  const waitIntro = () => (introBox && !introBox.hidden && !introBox.classList.contains("fade")) ? setTimeout(waitIntro, 500) : setTimeout(couponPopup, 1200);
  waitIntro();

  renderMemberBar();
  renderCatalog();
  setInterval(() => { syncOrders(); }, 30000);
})();
