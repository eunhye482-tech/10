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

  globalThis.hsPromo = {priceHtml, applyDeals};
  buildPromo();
  buildMore();
  renderCatalog();
})();
