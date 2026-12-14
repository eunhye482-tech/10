// 포트폴리오용 시안: 12월 특가·땡처리·원가처분, 회원가입(신규 쿠폰), 주문/배송조회, 공지사항, 고객센터
// 서버(shop-server.mjs) 없이 정적 페이지로 열어도 동작하도록 브라우저(localStorage)에만 저장합니다.
(() => {
  const DISCOUNT_RATE = 0.5; // 원래 가격의 50% 할인
  const SIGNUP_COUPON = 10000;
  const deals = [
    {key: "xmas", title: "12월 특가", tag: "연말 한정", lead: "겨울 현장 필수템을 반값에", until: "2026-12-31T23:59:59+09:00",
      ids: ["13936386185", "13834143683", "13916060719", "13843660795", "13791468025"]},
    {key: "clear", title: "땡처리", tag: "재고 정리", lead: "수량 소진 시 즉시 종료", until: "2026-12-20T23:59:59+09:00",
      ids: ["13821287433", "13643835614", "13910003986", "13931354894", "13862054843"]},
    {key: "cost", title: "원가처분", tag: "원가 이하", lead: "남는 거 없이 드립니다", until: "2026-12-24T23:59:59+09:00",
      ids: ["13854155077", "13780115344", "13844365374", "13820876229"]}
  ];
  const sale = price => Math.round(price * (1 - DISCOUNT_RATE) / 10) * 10;
  const ratePct = Math.round(DISCOUNT_RATE * 100);
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"})[c]);
  const find = id => products.find(product => product.id === id);
  const dealOf = id => deals.find(deal => deal.ids.includes(id));

  // 특가 가격을 상품 데이터에 반영 (장바구니·주문 금액도 할인가로 계산)
  function applyDeals() {
    for (const deal of deals) for (const id of deal.ids) {
      const product = find(id);
      if (product && product.originalPrice === undefined) {
        product.originalPrice = product.price;
        product.price = sale(product.price);
        product.deal = deal.title;
      }
    }
  }
  const priceHtml = product => product.originalPrice
    ? `<div class="deal-price"><s>${money(product.originalPrice)}</s><span><b class="rate">${ratePct}%</b><b class="sale">${money(product.price)}</b></span></div>`
    : `<div class="price">${money(product.price)}</div>`;

  // 상품 목록 카드에도 원래 가격(취소선) 표시
  const baseRenderCatalog = renderCatalog;
  renderCatalog = function () {
    applyDeals();
    baseRenderCatalog();
    for (const button of document.querySelectorAll("#products [data-product]")) {
      const product = find(button.dataset.product);
      if (!product?.originalPrice) continue;
      const card = button.closest(".card");
      card.querySelector(".price")?.replaceWith(Object.assign(document.createElement("div"), {innerHTML: priceHtml(product)}));
      card.insertAdjacentHTML("afterbegin", `<span class="deal-badge">${esc(product.deal)}</span>`);
      card.style.position = "relative";
    }
  };

  // 상품 상세 창에도 원래 가격(취소선) 표시
  const baseShowProduct = showProduct;
  showProduct = function (product) {
    applyDeals();
    baseShowProduct(product);
    if (!product?.originalPrice) return;
    const price = panel.querySelector(".detail .price");
    if (price) price.outerHTML = `<p class="deal-badge" style="position:static;display:inline-block;margin:0">${esc(product.deal)}</p>${priceHtml(product)}`;
  };

  // ===== 화면 만들기 =====
  const daysLeft = until => Math.max(0, Math.floor((new Date(until) - Date.now()) / 86400000));
  const dealCard = product => `<button type="button" class="deal-card" data-open="${product.id}">
    <span class="deal-badge">-${ratePct}%</span>
    <img src="${imageUrl(product.image)}" alt="" loading="lazy">
    <h3>${esc(product.name)}</h3>${priceHtml(product)}<span class="go">바로 보기 ›</span></button>`;

  function buildPromo() {
    applyDeals();
    const area = document.querySelector("#promoArea");
    if (!area) return;
    const slides = deals.map(deal => {
      const items = deal.ids.map(find).filter(Boolean);
      const snow = deal.key === "xmas" ? `<div class="snow" aria-hidden="true">${Array.from({length: 26}, (_, i) =>
        `<i style="left:${(i * 37) % 100}%;animation-duration:${4 + (i % 5)}s;animation-delay:-${i % 7}s;width:${3 + (i % 4)}px;height:${3 + (i % 4)}px"></i>`).join("")}</div>` : "";
      return `<div class="promo-slide" data-tone="${deal.key}" data-goto="deal-${deal.key}" role="group" aria-roledescription="슬라이드" aria-label="${deal.title}">
        ${snow}
        <div class="promo-copy">
          <span class="eyebrow">${deal.tag}</span>
          <h2>${deal.title}<br><em>최대 ${ratePct}%</em></h2>
          <p>${deal.lead}<span class="promo-countdown">D-${daysLeft(deal.until)}</span></p>
          <button type="button" class="promo-cta" data-goto="deal-${deal.key}">${deal.title} 전체 보기 ›</button>
        </div>
        <div class="promo-items">${items.slice(0, 3).map(product => `<button type="button" class="promo-item" data-open="${product.id}">
          <img src="${imageUrl(product.image)}" alt="" loading="lazy"><b>${esc(product.name)}</b>${priceHtml(product)}</button>`).join("")}</div>
      </div>`;
    }).join("");
    const sections = deals.map(deal => `<section class="deal-section reveal" id="deal-${deal.key}" data-tone="${deal.key}" aria-labelledby="deal-title-${deal.key}">
        <div class="deal-head"><div><h2 id="deal-title-${deal.key}">${deal.title}<small>${ratePct}% OFF</small></h2><p>${deal.lead}</p></div>
        <span class="deal-timer" data-until="${deal.until}"></span></div>
        <div class="deal-grid">${deal.ids.map(find).filter(Boolean).map(dealCard).join("")}</div>
      </section>`);
    const all = deals.flatMap(deal => deal.ids).map(find).filter(Boolean);
    const chip = product => `<button type="button" data-open="${product.id}"><img src="${imageUrl(product.image)}" alt="">${esc(product.name)} <s>${money(product.originalPrice)}</s> <strong>${money(product.price)}</strong></button>`;
    const marquee = `<div class="ad-marquee reveal" aria-label="특가 상품 광고"><div class="ad-marquee-track">${all.map(chip).join("")}${all.map(chip).join("")}</div></div>`;
    area.innerHTML = `<section class="promo-slider" aria-roledescription="회전 배너" aria-label="특가 기획전">
        <div class="promo-track">${slides}</div>
        <button type="button" class="promo-arrow prev" aria-label="이전 배너">‹</button>
        <button type="button" class="promo-arrow next" aria-label="다음 배너">›</button>
        <div class="promo-dots">${deals.map((deal, i) => `<button type="button" aria-label="${deal.title} 배너" data-dot="${i}"></button>`).join("")}</div>
      </section>${sections[0]}${marquee}${sections[1]}${sections[2]}`;
    startSlider(area.querySelector(".promo-slider"));
    area.addEventListener("click", event => {
      const open = event.target.closest("[data-open]");
      if (open) { event.stopPropagation(); showProduct(find(open.dataset.open)); return; }
      const go = event.target.closest("[data-goto]");
      if (go && !event.target.closest(".promo-arrow, .promo-dots")) document.getElementById(go.dataset.goto)?.scrollIntoView({behavior: "smooth"});
    });
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add("shown"); observer.unobserve(entry.target); }
    }, {threshold: 0.12}) : null;
    for (const element of area.querySelectorAll(".reveal")) observer ? observer.observe(element) : element.classList.add("shown");
    tickTimers();
    setInterval(tickTimers, 1000);
  }

  function tickTimers() {
    for (const timer of document.querySelectorAll(".deal-timer")) {
      let left = Math.max(0, new Date(timer.dataset.until) - Date.now()) / 1000;
      const d = Math.floor(left / 86400); left -= d * 86400;
      const pad = n => String(Math.floor(n)).padStart(2, "0");
      timer.textContent = `남은 시간 ${d}일 ${pad(left / 3600)}:${pad((left % 3600) / 60)}:${pad(left % 60)}`;
    }
  }

  function startSlider(slider) {
    const track = slider.querySelector(".promo-track");
    const dots = [...slider.querySelectorAll("[data-dot]")];
    let index = 0, timer, startX = null;
    const go = i => {
      index = (i + dots.length) % dots.length;
      track.style.transform = `translateX(-${index * 100}%)`;
      dots.forEach((dot, n) => dot.setAttribute("aria-current", String(n === index)));
    };
    const play = () => { clearInterval(timer); timer = setInterval(() => go(index + 1), 4500); };
    slider.querySelector(".prev").onclick = event => { event.stopPropagation(); go(index - 1); play(); };
    slider.querySelector(".next").onclick = event => { event.stopPropagation(); go(index + 1); play(); };
    dots.forEach(dot => dot.onclick = event => { event.stopPropagation(); go(Number(dot.dataset.dot)); play(); });
    slider.addEventListener("mouseenter", () => clearInterval(timer));
    slider.addEventListener("mouseleave", play);
    slider.addEventListener("touchstart", event => { startX = event.touches[0].clientX; clearInterval(timer); }, {passive: true});
    slider.addEventListener("touchend", event => {
      if (startX !== null) {
        const dx = event.changedTouches[0].clientX - startX;
        if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
      }
      startX = null; play();
    });
    go(0);
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) play();
  }

  // ===== 회원 (시안: 이 브라우저에만 저장, 비밀번호는 저장하지 않음) =====
  const store = {
    get: (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
    set: (key, value) => localStorage.setItem(key, JSON.stringify(value))
  };
  const members = () => store.get("hs-members", {});
  const currentMember = () => members()[store.get("hs-session", "")] || null;
  const saveMember = member => { const all = members(); all[member.email] = member; store.set("hs-members", all); };
  const memberShow = html => { show(html); panel.classList.add("member-dialog"); };
  dialog.addEventListener("close", () => panel.classList.remove("member-dialog"));

  function renderMemberBar() {
    const member = currentMember();
    const links = document.querySelector("#memberLinks");
    if (!links) return;
    const coupons = member ? member.coupons.filter(coupon => !coupon.used).length : 0;
    links.innerHTML = (member
      ? `<li><button type="button" data-member="mypage" class="strong">${esc(member.name)}님</button></li>
         <li><button type="button" data-member="mypage">내 쿠폰 ${coupons}</button></li>
         <li><button type="button" data-member="logout">로그아웃</button></li>`
      : `<li><button type="button" data-member="login">로그인</button></li>
         <li><button type="button" data-member="signup" class="strong">회원가입</button></li>`) +
      `<li><button type="button" data-member="orders">주문/배송조회</button></li>
       <li><button type="button" data-member="notice">공지사항</button></li>
       <li><button type="button" data-member="cs">고객센터</button></li>`;
  }

  function showSignup() {
    memberShow(`<h2 id="dialogTitle">회원가입</h2>
      <div class="coupon-ticket"><span>신규 가입 즉시 지급<br><small>3만원 이상 구매 시 사용</small></span><strong>${money(SIGNUP_COUPON)}</strong></div>
      <form id="signupForm">
        <label>이름 <input type="text" name="name" autocomplete="name" required maxlength="20"></label>
        <label>이메일 <input type="email" name="email" autocomplete="email" required></label>
        <label>비밀번호 <input type="password" name="password" autocomplete="new-password" minlength="4" required></label>
        <label class="check"><input type="checkbox" required> 이용약관 및 개인정보 수집에 동의합니다</label>
        <button class="primary">가입하고 쿠폰 받기</button>
        <p class="note">포트폴리오 시안입니다. 입력한 정보는 이 브라우저에만 저장되고, 비밀번호는 저장하지 않습니다.</p>
      </form>`);
    panel.querySelector("#signupForm").onsubmit = event => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const email = fields.email.trim().toLowerCase();
      if (members()[email]) { status.textContent = "이미 가입된 이메일입니다. 로그인해 주세요."; return; }
      const member = {name: fields.name.trim(), email, joined: new Date().toISOString(),
        coupons: [{id: "WELCOME10000", title: "신규가입 축하 쿠폰", amount: SIGNUP_COUPON, min: 30000, used: false}]};
      saveMember(member);
      store.set("hs-session", email);
      renderMemberBar();
      memberShow(`<h2 id="dialogTitle">가입을 축하합니다! 🎉</h2><p>${esc(member.name)}님께 쿠폰이 발급되었습니다.</p>
        <div class="coupon-ticket"><span>신규가입 축하 쿠폰<br><small>3만원 이상 구매 시 · 주문할 때 자동 적용</small></span><strong>${money(SIGNUP_COUPON)}</strong></div>
        <button class="primary" data-goto-shop>쇼핑하러 가기</button>`);
      panel.querySelector("[data-goto-shop]").onclick = () => { dialog.close(); document.querySelector("#promoArea")?.scrollIntoView({behavior: "smooth"}); };
    };
  }

  function showLogin() {
    memberShow(`<h2 id="dialogTitle">로그인</h2><form id="loginForm">
        <label>이메일 <input type="email" name="email" autocomplete="email" required></label>
        <label>비밀번호 <input type="password" name="password" autocomplete="current-password" required></label>
        <button class="primary">로그인</button></form>
      <p class="note">아직 회원이 아니신가요? <button type="button" data-member="signup">회원가입하고 ${money(SIGNUP_COUPON)} 쿠폰 받기</button></p>
      <p class="note">시안용 로그인입니다. 이 브라우저에서 가입한 이메일로 로그인됩니다.</p>`);
    panel.querySelector("#loginForm").onsubmit = event => {
      event.preventDefault();
      const email = new FormData(event.currentTarget).get("email").trim().toLowerCase();
      if (!members()[email]) { status.textContent = "가입 정보가 없습니다. 회원가입을 먼저 해 주세요."; return; }
      store.set("hs-session", email);
      renderMemberBar();
      dialog.close();
    };
  }

  function showMyPage() {
    const member = currentMember();
    if (!member) return showLogin();
    const orders = store.get("hs-orders", []).filter(order => order.email === member.email);
    memberShow(`<h2 id="dialogTitle">마이페이지</h2><p><strong>${esc(member.name)}</strong>님 · ${esc(member.email)}</p>
      <h3>내 쿠폰</h3>${member.coupons.map(coupon => `<div class="coupon-ticket ${coupon.used ? "used" : ""}"><span>${esc(coupon.title)}<br><small>${money(coupon.min)} 이상 구매 시${coupon.used ? " · 사용 완료" : ""}</small></span><strong>${money(coupon.amount)}</strong></div>`).join("")}
      <h3>최근 주문</h3>${orders.length ? orders.map(order => `<div class="line"><span>${esc(order.code)} · ${money(order.total)}</span><button type="button" data-order="${esc(order.code)}">배송 조회</button></div>`).join("") : "<p>주문 내역이 없습니다.</p>"}`);
  }

  // ===== 주문 (서버가 없을 때는 시안용 주문으로 처리) =====
  let serverAvailable = false;
  fetch("/api/store").then(response => { serverAvailable = response.ok; }).catch(() => { serverAvailable = false; });

  const steps = ["주문 접수", "상품 준비", "배송 중", "배송 완료"];
  const orderStep = order => {
    const minutes = (Date.now() - new Date(order.created)) / 60000;
    return minutes < 2 ? 0 : minutes < 10 ? 1 : minutes < 60 ? 2 : 3;
  };

  const serverCheckout = orderCheckout;
  orderCheckout = function () {
    if (serverAvailable) return serverCheckout();
    const member = currentMember();
    const items = [...cart].map(([id, quantity]) => ({product: find(id), quantity})).filter(item => item.product);
    const goods = items.reduce((sum, item) => sum + item.product.price * item.quantity, 0);
    const delivery = items.reduce((max, item) => Math.max(max, item.product.delivery), 0);
    const coupon = member?.coupons.find(c => !c.used && goods >= c.min);
    const discount = coupon ? coupon.amount : 0;
    const total = goods + delivery - discount;
    memberShow(`<h2 id="dialogTitle">주문하기</h2>
      <div class="line"><span>상품 금액</span><strong>${money(goods)}</strong></div>
      <div class="line"><span>배송비</span><strong>${money(delivery)}</strong></div>
      ${coupon ? `<div class="line"><span>${esc(coupon.title)}</span><strong style="color:#e5162b">-${money(discount)}</strong></div>`
        : `<p class="note">${member ? "3만원 이상 구매 시 신규가입 쿠폰이 적용됩니다." : `회원가입하면 ${money(SIGNUP_COUPON)} 쿠폰을 바로 쓸 수 있어요.`}</p>`}
      <div class="line"><span>결제 예정 금액</span><strong style="font-size:1.4rem">${money(total)}</strong></div>
      <form id="demoCheckout">
        <label>받는 분 <input type="text" name="name" value="${esc(member?.name || "")}" required></label>
        <label>이메일 <input type="email" name="email" value="${esc(member?.email || "")}" required></label>
        <label>주소 <input type="text" name="address" placeholder="시안용 가상 주소" required></label>
        <button class="primary">${money(total)} 결제하기 (시안)</button>
        <p class="note">포트폴리오 시안이라 실제 결제는 되지 않습니다.</p>
      </form>`);
    panel.querySelector("#demoCheckout").onsubmit = event => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const now = new Date();
      const code = "HS" + now.toISOString().slice(2, 10).replace(/-/g, "") + String(Math.floor(Math.random() * 9000) + 1000);
      const order = {code, email: fields.email.trim().toLowerCase(), name: fields.name, created: now.toISOString(),
        items: items.map(item => ({name: item.product.name, quantity: item.quantity})), total,
        tracking: "6" + String(Math.floor(Math.random() * 1e11)).padStart(11, "0")};
      store.set("hs-orders", [order, ...store.get("hs-orders", [])]);
      if (coupon) { coupon.used = true; saveMember(member); renderMemberBar(); }
      cart.clear();
      updateCart();
      memberShow(`<h2 id="dialogTitle">주문이 완료되었습니다</h2><p>주문번호 <strong>${code}</strong></p><p>주문/배송조회에서 주문번호와 이메일로 확인할 수 있어요.</p>
        <button class="primary" data-order="${code}">배송 조회하기</button>`);
    };
  };

  function renderDemoOrder(order) {
    const step = orderStep(order);
    memberShow(`<h2 id="dialogTitle">주문/배송 조회</h2><p>주문번호 <strong>${esc(order.code)}</strong> · ${new Date(order.created).toLocaleString("ko-KR")}</p>
      <ol class="order-steps">${steps.map((label, i) => `<li class="${i <= step ? "done" : ""}">${label}</li>`).join("")}</ol>
      <p>운송장 ${step >= 2 ? `현장택배 ${esc(order.tracking)}` : "상품 준비 후 등록됩니다"}</p>
      <ul>${order.items.map(item => `<li>${esc(item.name)} × ${item.quantity}</li>`).join("")}</ul>
      <p><strong>결제 금액 ${money(order.total)}</strong></p>`);
  }

  function showOrders() {
    const member = currentMember();
    const mine = member ? store.get("hs-orders", []).filter(order => order.email === member.email) : [];
    memberShow(`<h2 id="dialogTitle">주문/배송조회</h2>
      ${mine.length ? `<h3>${esc(member.name)}님의 주문</h3>${mine.map(order => `<div class="line"><span>${esc(order.code)} · ${steps[orderStep(order)]}</span><button type="button" data-order="${esc(order.code)}">상세</button></div>`).join("")}<h3>다른 주문 조회</h3>` : ""}
      <form id="demoLookup">
        <label>주문번호 <input type="text" name="code" autocomplete="off" required></label>
        <label>이메일 <input type="email" name="email" value="${esc(member?.email || "")}" required></label>
        <button class="primary">조회</button></form>`);
    panel.querySelector("#demoLookup").onsubmit = async event => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(event.currentTarget));
      const local = store.get("hs-orders", []).find(order => order.code === fields.code.trim().toUpperCase() && order.email === fields.email.trim().toLowerCase());
      if (local) return renderDemoOrder(local);
      if (serverAvailable) {
        try { return renderOrder(await request("/api/orders/lookup", fields), fields); } catch {}
      }
      status.textContent = "주문 정보를 찾을 수 없습니다. 주문번호와 이메일을 확인해 주세요.";
    };
  }

  const notices = [
    {pin: true, date: "2026-12-14", title: "[이벤트] 12월 특가·땡처리·원가처분 최대 50% 할인", body: "연말을 맞아 겨울 현장 필수품과 재고 상품을 반값에 드립니다.\n· 12월 특가: 12월 31일까지\n· 땡처리: 12월 20일까지 (수량 소진 시 조기 종료)\n· 원가처분: 12월 24일까지"},
    {pin: true, date: "2026-12-10", title: "[혜택] 신규 회원 10,000원 쿠폰 즉시 지급", body: "회원가입만 하면 10,000원 할인 쿠폰을 바로 드립니다.\n3만원 이상 구매 시 주문할 때 자동으로 적용됩니다."},
    {pin: false, date: "2026-12-08", title: "연말연시 배송 및 고객센터 휴무 안내", body: "12월 31일(목) ~ 1월 1일(금)은 택배사 휴무로 출고가 없습니다.\n12월 30일 오후 2시 이전 결제 건까지 연내 출고됩니다."},
    {pin: false, date: "2026-11-28", title: "동절기 제설함·방한용품 입고 안내", body: "제설함(250L·400L), 핫팩, 방한 귀마개, 넥워머 등 겨울 현장용품이 입고되었습니다."},
    {pin: false, date: "2026-11-15", title: "사업장 대량 구매 견적 안내", body: "상품 상세의 ‘대량 견적’ 버튼으로 수량과 납기를 남겨 주시면 견적을 안내해 드립니다."}
  ];
  function showNotices() {
    memberShow(`<h2 id="dialogTitle">공지사항</h2><ul class="notice-list">${notices.map((notice, i) => `<li><details ${i === 0 ? "open" : ""}>
      <summary><span>${notice.pin ? '<b class="pin">공지</b>' : ""}${esc(notice.title)}</span><small>${notice.date}</small></summary><p>${esc(notice.body)}</p></details></li>`).join("")}</ul>`);
  }

  const faqs = [
    ["배송은 얼마나 걸리나요?", "오후 2시 이전 결제 시 당일 출고되며, 보통 1~2일 안에 받으실 수 있습니다. 제설함·천막 등 대형 상품은 2~4일 걸릴 수 있어요."],
    ["신규가입 쿠폰은 어떻게 쓰나요?", "회원가입 즉시 10,000원 쿠폰이 발급되고, 3만원 이상 주문할 때 자동으로 적용됩니다."],
    ["교환·반품은 어떻게 하나요?", "상품 수령 후 7일 이내에 고객센터나 1:1 문의로 접수해 주세요. 사용한 보호구는 위생상 교환·반품이 어렵습니다."],
    ["세금계산서 발행이 되나요?", "사업자 주문은 주문 후 1:1 문의에 사업자등록번호를 남겨 주시면 발행해 드립니다."]
  ];
  function showCustomerCenter() {
    memberShow(`<h2 id="dialogTitle">고객센터</h2>
      <div class="cs-call"><span>상담 전화 (시안용 번호)</span><strong>02-000-0000</strong><small>평일 09:00~18:00 · 점심 12:00~13:00 · 주말·공휴일 휴무</small></div>
      <div class="actions"><button type="button" data-shop-action="question">1:1 상품 문의</button><button type="button" data-shop-action="inquiry">문의 답변 확인</button><button type="button" data-member="orders">주문/배송조회</button><button type="button" data-member="notice">공지사항</button></div>
      <h3>자주 묻는 질문</h3><ul class="notice-list">${faqs.map(([q, a]) => `<li><details><summary><span>Q. ${esc(q)}</span></summary><p>${esc(a)}</p></details></li>`).join("")}</ul>`);
  }

  // 데모 모드에서는 기존 메뉴의 '주문·배송 조회'도 새 조회 화면 사용
  const serverLookup = actions.lookup;
  actions.lookup = () => (serverAvailable ? serverLookup() : showOrders());

  const memberActions = {signup: showSignup, login: showLogin, mypage: showMyPage, orders: showOrders, notice: showNotices, cs: showCustomerCenter,
    logout: () => { store.set("hs-session", ""); renderMemberBar(); }};
  document.body.addEventListener("click", event => {
    const button = event.target.closest("[data-member]");
    if (button) { memberActions[button.dataset.member]?.(); return; }
    const order = event.target.closest("[data-order]");
    if (order) {
      const found = store.get("hs-orders", []).find(item => item.code === order.dataset.order);
      if (found) renderDemoOrder(found);
    }
  });

  // ===== 착용하지 않았을 때 생길 수 있는 사고 (일러스트) =====
  const worker = (x, y, extra = "") => `<g transform="translate(${x} ${y})">
      <circle cx="0" cy="-58" r="11" fill="#f2c9a0"/>
      <rect x="-12" y="-46" width="24" height="34" rx="8" fill="#3b6ea5"/>
      <path d="M-6 -12 L-10 14 M6 -12 L10 14" stroke="#2b2c31" stroke-width="7" stroke-linecap="round"/>
      <path d="M-12 -40 L-22 -20 M12 -40 L22 -20" stroke="#3b6ea5" stroke-width="6" stroke-linecap="round"/>${extra}</g>`;
  const warn = (x, y) => `<g transform="translate(${x} ${y})"><path d="M0 -16 L15 10 H-15 Z" fill="#ffc400" stroke="#17181c" stroke-width="2.5" stroke-linejoin="round"/><path d="M0 -6 V2" stroke="#17181c" stroke-width="3" stroke-linecap="round"/><circle cy="6" r="1.8" fill="#17181c"/></g>`;
  const accidents = [
    {title: "안전화를 신지 않으면", risk: "떨어지는 자재에 발등이 짓눌리거나, 바닥의 못을 밟아 발바닥을 다칠 수 있어요.", fix: "철판 내장 안전화",
      ids: ["13848413235", "13785001008"], cat: "안전화",
      svg: `<rect width="240" height="160" fill="#fff4e0"/><rect y="128" width="240" height="32" fill="#c9b79c"/>
        ${worker(90, 114)}
        <path d="M78 128 h14 M100 128 h14" stroke="#f2c9a0" stroke-width="6" stroke-linecap="round"/>
        <g><rect x="120" y="42" width="62" height="20" rx="3" fill="#7d7a73" stroke="#4a4844" stroke-width="2"><animateTransform attributeName="transform" type="translate" values="0 0;-14 60;-14 60;0 0" keyTimes="0;0.35;0.9;1" dur="3s" repeatCount="indefinite"/></rect></g>
        <path d="M150 140 l4 -12 l4 12" fill="#9aa0a6"/><path d="M60 140 l3 -9 l3 9" fill="#9aa0a6"/>
        ${warn(200, 30)}`},
    {title: "방진마스크를 쓰지 않으면", risk: "절단·연마 작업의 미세 분진이 폐에 쌓여 호흡기 질환으로 이어질 수 있어요.", fix: "1급·특급 방진마스크",
      ids: ["13854155077", "13780115344"], search: "방진마스크",
      svg: `<rect width="240" height="160" fill="#eef1f4"/><rect y="128" width="240" height="32" fill="#b8bcc2"/>
        ${worker(80, 114)}
        <rect x="104" y="80" width="40" height="18" rx="4" fill="#555"/><circle cx="150" cy="89" r="12" fill="#888" stroke="#333" stroke-width="3"/>
        ${Array.from({length: 18}, (_, i) => `<circle cx="${100 + (i * 13) % 70}" cy="${40 + (i * 17) % 50}" r="${2 + i % 3}" fill="#8d8a84" opacity=".7"><animate attributeName="cx" values="${150 - (i % 5) * 6};${86 + (i % 3) * 2}" dur="${1.6 + (i % 4) * 0.3}s" repeatCount="indefinite"/><animate attributeName="cy" values="${88 - (i % 6) * 6};${58}" dur="${1.6 + (i % 4) * 0.3}s" repeatCount="indefinite"/></circle>`).join("")}
        ${warn(205, 30)}`},
    {title: "용접방화포를 깔지 않으면", risk: "튄 불티가 주변 자재에 옮겨 붙어 큰 화재로 번질 수 있어요.", fix: "KFI 인증 용접방화포·불티방지커버",
      ids: ["13893474670", "13871321744"], cat: "용접안전",
      svg: `<rect width="240" height="160" fill="#1d1f26"/><rect y="128" width="240" height="32" fill="#3a3c44"/>
        ${worker(60, 114, '<rect x="-14" y="-72" width="28" height="22" rx="4" fill="#2b2c31"/><rect x="-9" y="-64" width="18" height="6" fill="#4fd1ff"/>')}
        <path d="M82 94 L104 100" stroke="#999" stroke-width="4"/><circle cx="106" cy="101" r="4" fill="#fff"><animate attributeName="r" values="3;6;3" dur=".3s" repeatCount="indefinite"/></circle>
        ${Array.from({length: 12}, (_, i) => `<circle r="2" fill="#ffb300"><animateMotion dur="${0.8 + (i % 4) * 0.2}s" repeatCount="indefinite" path="M106 101 Q${130 + i * 6} ${60 + (i % 3) * 10} ${150 + i * 6} 128"/></circle>`).join("")}
        <rect x="160" y="100" width="56" height="28" fill="#a0784a"/>
        <path d="M170 100 q6 -26 14 -8 q4 -22 12 -4 q6 -18 10 6 z" fill="#ff6a00"><animate attributeName="opacity" values="1;.6;1" dur=".5s" repeatCount="indefinite"/></path>
        ${warn(205, 30)}`},
    {title: "구명조끼를 입지 않으면", risk: "선박·수변 작업 중 물에 빠졌을 때 몸이 떠 있지 못해 위험해질 수 있어요.", fix: "팽창식 구명조끼·구명환",
      ids: ["13640480476", "13622416907"], cat: "수상안전",
      svg: `<rect width="240" height="160" fill="#dff3ff"/><rect y="0" width="240" height="70" fill="#bfe6ff"/>
        <path d="M0 80 q20 -10 40 0 t40 0 t40 0 t40 0 t40 0 t40 0 V160 H0 Z" fill="#2f86c9"><animateTransform attributeName="transform" type="translate" values="0 0;-20 0;0 0" dur="3s" repeatCount="indefinite"/></path>
        <rect x="150" y="50" width="80" height="22" rx="6" fill="#ffffff" stroke="#17181c" stroke-width="2"/><rect x="170" y="30" width="30" height="20" fill="#e5162b"/>
        <g><circle cx="90" cy="88" r="11" fill="#f2c9a0"/><path d="M70 74 l8 10 M110 74 l-8 10" stroke="#f2c9a0" stroke-width="6" stroke-linecap="round"/><animateTransform attributeName="transform" type="translate" values="0 0;0 8;0 0" dur="1.4s" repeatCount="indefinite"/></g>
        ${warn(30, 30)}`},
    {title: "신호수 조끼를 입지 않으면", risk: "도로 작업 중 운전자가 작업자를 늦게 알아봐 차량 충돌 사고가 날 수 있어요.", fix: "형광 신호수 조끼·경광봉",
      ids: ["13641967486", "13862178813"], cat: "도로안전",
      svg: `<rect width="240" height="160" fill="#2a2d36"/><rect y="104" width="240" height="56" fill="#4a4d55"/><path d="M0 132 H240" stroke="#fff" stroke-width="4" stroke-dasharray="18 14"/>
        ${worker(150, 118).replace('#3b6ea5', '#3a3c44').replace('#3b6ea5', '#3a3c44')}
        <g><rect x="10" y="92" width="70" height="30" rx="8" fill="#e5e5e5"/><rect x="22" y="80" width="40" height="18" rx="5" fill="#cfd8e3"/><circle cx="26" cy="124" r="8" fill="#17181c"/><circle cx="66" cy="124" r="8" fill="#17181c"/>
          <path d="M80 100 L130 88 L130 116 Z" fill="#fff6a8" opacity=".35"/>
          <animateTransform attributeName="transform" type="translate" values="-60 0;30 0" dur="3s" repeatCount="indefinite"/></g>
        <path d="M170 84 l10 -12 l-4 14 z" fill="#e5162b"/>
        ${warn(205, 30)}`}
  ];

  function buildAccidents() {
    const cards = accidents.map((item, index) => `<article class="accident-card reveal">
        <svg viewBox="0 0 240 160" role="img" aria-label="${esc(item.title)} 생길 수 있는 사고 그림">${item.svg}</svg>
        <div><span class="accident-no">사고 사례 ${index + 1}</span><h3>${esc(item.title)}</h3><p>${esc(item.risk)}</p>
        <p class="accident-fix">✔ 이렇게 예방하세요: <strong>${esc(item.fix)}</strong></p>
        <div class="accident-products">${item.ids.map(find).filter(Boolean).map(product => `<button type="button" data-open="${product.id}"><img src="${imageUrl(product.image)}" alt="" loading="lazy"><span>${esc(product.name)}<b>${money(product.price)}</b></span></button>`).join("")}</div>
        <button type="button" class="accident-more" ${item.cat ? `data-row="${esc(item.cat)}"` : `data-search="${esc(item.search)}"`}>관련 상품 모두 보기 ›</button></div>
      </article>`).join("");
    return `<section class="accident-section" id="accidents" aria-labelledby="accidentTitle">
      <div class="deal-head"><div><h2 id="accidentTitle">안 쓰면 이런 사고가 납니다</h2><p>보호구 하나가 사고를 막습니다. 현장에서 자주 생기는 사고와 예방 용품을 확인하세요.</p></div></div>
      <div class="accident-grid">${cards}</div></section>`;
  }

  // ===== 카테고리 순서대로 가로 스크롤 진열 =====
  function buildCategoryRows() {
    const names = [...category.options].map(option => option.value).filter(name => name !== "전체");
    return `<section class="category-rows" aria-label="카테고리별 전체 상품">${names.map(name => {
      const list = products.filter(product => product.category === name);
      if (!list.length) return "";
      return `<section class="category-row reveal" id="row-${esc(name)}" aria-labelledby="rowTitle-${esc(name)}">
        <div class="row-head"><h2 id="rowTitle-${esc(name)}">${esc(name)} <small>${list.length}개</small></h2>
          <div class="row-tools"><button type="button" class="row-arrow" data-scroll="-1" aria-label="${esc(name)} 왼쪽으로">‹</button><button type="button" class="row-arrow" data-scroll="1" aria-label="${esc(name)} 오른쪽으로">›</button></div></div>
        <div class="row-strip" tabindex="0" aria-label="${esc(name)} 상품 목록, 옆으로 스크롤">${list.map(dealCardOrPlain).join("")}</div>
      </section>`;
    }).join("")}</section>`;
  }
  const dealCardOrPlain = product => `<button type="button" class="deal-card row-card" data-open="${product.id}">
    ${product.originalPrice ? `<span class="deal-badge">${esc(product.deal)}</span>` : ""}
    <img src="${imageUrl(product.image)}" alt="" loading="lazy"><h3>${esc(product.name)}</h3>${priceHtml(product)}</button>`;

  function buildMore() {
    const area = document.querySelector("#promoArea");
    if (!area) return;
    area.insertAdjacentHTML("beforeend", buildAccidents() + buildCategoryRows());
    const observer = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.add("shown"); observer.unobserve(entry.target); }
    }, {threshold: 0.08}) : null;
    for (const element of area.querySelectorAll(".accident-section .reveal, .category-row.reveal")) observer ? observer.observe(element) : element.classList.add("shown");
    area.addEventListener("click", event => {
      const arrow = event.target.closest("[data-scroll]");
      if (arrow) {
        const strip = arrow.closest(".category-row").querySelector(".row-strip");
        strip.scrollBy({left: Number(arrow.dataset.scroll) * strip.clientWidth * 0.85, behavior: "smooth"});
      }
      const row = event.target.closest("[data-row]");
      if (row) document.getElementById("row-" + row.dataset.row)?.scrollIntoView({behavior: "smooth", block: "start"});
      const search = event.target.closest("[data-search]");
      if (search) {
        category.value = "전체";
        productSearch.value = search.dataset.search;
        resetCatalog();
        document.querySelector("#catalog").scrollIntoView({behavior: "smooth"});
      }
    });
  }

  renderMemberBar();
  buildPromo();
  buildMore();
  renderCatalog();
})();
