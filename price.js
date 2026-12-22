// =====================================================
// ===== 찾기 · 가격 비교 =====
// =====================================================
// 같은 제품을 파는 곳을 여러 개 적으면, ml당 가격을 계산해서 싼 순서대로 막대로 보여 준다.
//   총 용량   = 본품 + 증정
//   총 금액   = 가격 + 배송비
//   ml당 가격 = 총 금액 ÷ 총 용량
// 공식 판매처(sellers.js)가 아닌 곳은 회색으로 "정품 확인 필요"를 표시하고, "공식만 보기"를 켜면 숨긴다.
//
// 저장: 화장품 기록(products) 안에 prices라는 칸으로 넣는다. (성분 분석과 같은 방식)
//   { offers: [{ title: 붙여 넣은 상품명, store: 판매처, price: 가격, volume: 본품, bonus: 증정, shipping: 배송비 }],
//     savedAt: 저장한 날짜 }
//   volume이 0이면 용량을 아직 모르는 곳. ml당 가격 없이 "용량 확인 필요"로 보여 준다.
//   제품에 딸린 기록이라 내보내기·기기 연동에 저절로 함께 들어간다.
//   계산 결과는 저장하지 않고, 열 때마다 다시 계산한다.

const searchTabs = document.querySelectorAll("#screen-search .sub-tab");
const priceForm = document.getElementById("price-form");
const priceRows = document.getElementById("price-rows");
const priceRowTemplate = document.getElementById("price-row-template");
const priceResult = document.getElementById("price-result");
const priceTitle = document.getElementById("price-title");
const priceSkipNote = document.getElementById("price-skip-note");
const priceHiddenNote = document.getElementById("price-hidden-note");
const officialOnly = document.getElementById("official-only");
const priceBars = document.getElementById("price-bars");
const priceSaveForm = document.getElementById("price-save-form");
const priceSaveNote = document.getElementById("price-save-note");
const savedPriceList = document.getElementById("saved-price-list");


// ----- 찾기 화면 · 탭 바꾸기 (성분 분석 / 가격 비교) -----

// name: "analysis"(성분 분석) 또는 "price"(가격 비교)
function showSearchPanel(name) {
  searchTabs.forEach(function (tab) {
    const isActive = tab.dataset.panel === name;
    tab.classList.toggle("is-active", isActive);
    tab.setAttribute("aria-selected", isActive ? "true" : "false");
    document.getElementById("panel-" + tab.dataset.panel).hidden = !isActive;
  });
}

searchTabs.forEach(function (tab) {
  tab.addEventListener("click", function () {
    showSearchPanel(tab.dataset.panel);
  });
});


// ----- 판매처 입력 칸 -----

// 판매처 입력 칸 하나 추가. offer가 있으면 그 내용으로 채움
function addPriceRow(offer) {
  const row = priceRowTemplate.content.firstElementChild.cloneNode(true);
  if (offer) {
    row.querySelectorAll("input").forEach(function (input) {
      // 증정·배송비가 0이면 빈칸으로 (빈칸 = 없음)
      input.value = offer[input.name] || "";
    });
  }
  row.querySelector(".remove-button").addEventListener("click", function () {
    row.remove();
    updatePriceRows();
    refreshPriceResult();
  });
  setUpTitleReader(row);
  row.querySelector("[name=store]").addEventListener("input", function () {
    updateSellerTag(row);
  });
  priceRows.appendChild(row);
  updateSellerTag(row);
  updatePriceRows();
  return row;
}

// 상품명을 붙여 넣으면 용량을 읽어 본품·증정 칸을 채움 (읽는 규칙은 title-reader.js)
function setUpTitleReader(row) {
  const title = row.querySelector("[name=title]");
  const volume = row.querySelector("[name=volume]");
  const bonus = row.querySelector("[name=bonus]");
  const note = row.querySelector(".title-note");
  let last = readTitle(title.value); // 바로 전에 읽은 결과

  const showNote = function (text) {
    note.textContent = text;
    note.hidden = !text;
  };
  const needText = function () {
    return "용량 확인 필요 · " + last.note;
  };
  if (title.value && !volume.value) showNote(needText()); // 용량을 모른 채 저장한 기록을 다시 열었을 때

  title.addEventListener("input", function () {
    const now = readTitle(title.value);
    // 앱이 채운 값 그대로인지. 직접 고친 값이면 지우지 않음
    const isAutoValue = last.volume > 0 && Number(volume.value) === last.volume &&
      Number(bonus.value) === last.bonus;
    const isSame = now.volume === last.volume && now.bonus === last.bonus;
    last = now;

    if (now.volume > 0) {
      if (!isSame || !volume.value) {
        volume.value = now.volume;
        bonus.value = now.bonus || "";
      }
      const isFilled = Number(volume.value) === now.volume && Number(bonus.value) === now.bonus;
      showNote(isFilled ? now.note : "직접 고친 용량을 그대로 뒀어요.");
      return;
    }
    if (isAutoValue) {
      volume.value = "";
      bonus.value = "";
    }
    showNote(title.value.trim() && !volume.value ? needText() : "");
  });

  // 용량을 직접 고치면 안내를 치우고, 다시 비우면 "용량 확인 필요"로
  [volume, bonus].forEach(function (input) {
    input.addEventListener("input", function () {
      showNote(title.value.trim() && !volume.value ? needText() : "");
    });
  });
}

// 판매처 이름을 적으면 옆에 "공식"인지 "정품 확인 필요"인지 보여 줌
function updateSellerTag(row) {
  const store = row.querySelector("[name=store]").value.trim();
  const tag = row.querySelector(".seller-tag");
  const isOfficial = isOfficialSeller(store);
  tag.hidden = !store;
  tag.textContent = isOfficial ? "공식" : "정품 확인 필요";
  tag.classList.toggle("is-unverified", !isOfficial);
}

// 번호를 다시 매기고, 하나만 남으면 "빼기" 버튼을 숨김
function updatePriceRows() {
  const rows = priceRows.children;
  Array.from(rows).forEach(function (row, index) {
    row.querySelector(".price-row-title").textContent = "판매처 " + (index + 1);
    const button = row.querySelector(".remove-button");
    button.hidden = rows.length === 1;
    button.setAttribute("aria-label", "판매처 " + (index + 1) + " 빼기");
  });
}

function fillPriceRows(offers) {
  priceRows.innerHTML = "";
  offers.forEach(addPriceRow);
}

// 입력 칸 → 판매처 목록 (덜 채운 칸도 그대로 들어 있음)
function readPriceRows() {
  return Array.from(priceRows.children).map(function (row) {
    const valueOf = function (name) {
      return row.querySelector("[name=" + name + "]").value.trim();
    };
    return {
      title: valueOf("title"),
      store: valueOf("store"),
      price: Number(valueOf("price")),
      volume: Number(valueOf("volume")),
      bonus: Number(valueOf("bonus")),
      shipping: Number(valueOf("shipping")),
    };
  });
}


// ----- 계산 -----

// 판매처 이름과 가격이 있는지 (저장된 기록이 이상할 때도 걸러 냄). 용량은 0(모름)이어도 됨
function isPriceOffer(offer) {
  return Boolean(offer) && typeof offer.store === "string" && offer.store !== "" &&
    Number.isFinite(offer.price) && offer.price > 0 &&
    Number.isFinite(offer.volume) && offer.volume >= 0 &&
    Number.isFinite(offer.bonus) && offer.bonus >= 0 &&
    Number.isFinite(offer.shipping) && offer.shipping >= 0;
}

// 용량을 아직 모르는 판매처들
function unknownVolumeOffers(offers) {
  return offers.filter(function (offer) {
    return isPriceOffer(offer) && offer.volume === 0;
  });
}

// 판매처 목록 → 총 용량·총 금액·ml당 가격을 붙여 싼 순서로
function comparePrices(offers) {
  const rows = offers.filter(function (offer) {
    return isPriceOffer(offer) && offer.volume > 0;
  }).map(function (offer) {
    const totalVolume = offer.volume + offer.bonus;
    const totalPrice = offer.price + offer.shipping;
    return {
      offer: offer,
      totalVolume: totalVolume,
      totalPrice: totalPrice,
      perMl: totalPrice / totalVolume,
      isOfficial: isOfficialSeller(offer.store),
    };
  }).sort(function (a, b) {
    return a.perMl - b.perMl;
  });
  // "가장 싼 곳"은 공식 판매처 중에서만 고름. 공식이 하나도 없으면 아무 데도 붙이지 않음
  const best = rows.find(function (row) {
    return row.isOfficial;
  });
  rows.forEach(function (row) {
    // 똑같이 싼 곳이 여러 개면 모두 "가장 싼 곳" (아주 작은 소수점 계산 오차는 무시)
    row.isCheapest = row.isOfficial && row.perMl <= best.perMl * (1 + 1e-9);
  });
  return rows;
}

// 412.345 → "412.3" (소수점 한 자리까지)
function formatAmount(number) {
  return number.toLocaleString("ko-KR", { maximumFractionDigits: 1 });
}


// ----- 결과 그리기 -----

// maxPerMl: 가장 비싼 곳의 ml당 가격. 이 값이 막대 전체 길이가 됨
function makePriceBar(row, maxPerMl) {
  const offer = row.offer;
  const li = document.createElement("li");
  li.className = "price-item";
  if (row.isCheapest) li.classList.add("is-cheapest");
  if (!row.isOfficial) li.classList.add("is-unverified");

  const head = document.createElement("div");
  head.className = "price-item-head";
  const store = makeSpan("price-store", offer.store);
  if (row.isCheapest) store.appendChild(makeSpan("price-best", "공식 중 가장 싼 곳"));
  if (!row.isOfficial) store.appendChild(makeSpan("seller-tag is-unverified", "정품 확인 필요"));
  head.appendChild(store);
  head.appendChild(makeSpan("price-per-ml", "ml당 " + formatAmount(row.perMl) + "원"));
  li.appendChild(head);

  const bar = document.createElement("div");
  bar.className = "price-bar";
  bar.setAttribute("aria-hidden", "true"); // 같은 내용이 글로도 있어서 화면 읽기 기능은 건너뜀
  const fill = document.createElement("div");
  fill.className = "price-bar-fill";
  fill.style.width = (row.perMl / maxPerMl) * 100 + "%";
  bar.appendChild(fill);
  li.appendChild(bar);

  li.appendChild(makeSpan(
    "product-info",
    "총 " + formatAmount(row.totalVolume) + "ml" +
    (offer.bonus ? " (본품 " + formatAmount(offer.volume) + " + 증정 " + formatAmount(offer.bonus) + ")" : "")
  ));
  li.appendChild(makeSpan("product-info", totalPriceText(offer)));
  return li;
}

function totalPriceText(offer) {
  return "총 " + formatPrice(offer.price + offer.shipping) +
    (offer.shipping
      ? " (가격 " + formatPrice(offer.price) + " + 배송비 " + formatPrice(offer.shipping) + ")"
      : " (배송비 없음)");
}

// 용량을 모르는 곳: 막대 없이 맨 아래에 보여 줌
function makeUnknownItem(offer) {
  const isOfficial = isOfficialSeller(offer.store);
  const li = document.createElement("li");
  li.className = "price-item";
  if (!isOfficial) li.classList.add("is-unverified");
  const head = document.createElement("div");
  head.className = "price-item-head";
  const store = makeSpan("price-store", offer.store);
  if (!isOfficial) store.appendChild(makeSpan("seller-tag is-unverified", "정품 확인 필요"));
  head.appendChild(store);
  head.appendChild(makeSpan("price-per-ml", "용량 확인 필요"));
  li.appendChild(head);
  li.appendChild(makeSpan("product-info", totalPriceText(offer)));
  li.appendChild(makeSpan("product-info", "위의 본품 칸에 용량을 적으면 ml당 가격을 계산해요."));
  return li;
}

// 지금 입력 칸으로 결과를 그림. 보여 줄 판매처가 하나도 없으면 결과를 숨김
function renderPriceResult() {
  const offers = readPriceRows();
  const rows = comparePrices(offers);
  priceSaveNote.textContent = "";
  const unknown = unknownVolumeOffers(offers);
  priceResult.hidden = rows.length + unknown.length === 0;
  if (priceResult.hidden) return;

  priceTitle.textContent = priceForm.elements.name.value.trim() || "이름 없는 제품";
  const skipped = offers.length - rows.length - unknown.length;
  priceSkipNote.hidden = skipped === 0;
  priceSkipNote.textContent = "아직 다 채우지 않은 판매처 " + skipped + "곳은 빼고 계산했어요.";

  const shown = rows.filter(function (row) {
    return row.isOfficial || !officialOnly.checked;
  });
  const shownUnknown = unknown.filter(function (offer) {
    return isOfficialSeller(offer.store) || !officialOnly.checked;
  });
  const shownCount = shown.length + shownUnknown.length;
  const hiddenCount = rows.length + unknown.length - shownCount;
  priceHiddenNote.hidden = hiddenCount === 0;
  priceHiddenNote.textContent = "정품 확인이 필요한 판매처 " + hiddenCount + "곳은 숨겼어요. " +
    (shownCount ? "" : "보여 줄 공식 판매처가 없어요. ") + "모두 보려면 '공식만 보기'를 꺼 주세요.";

  priceBars.innerHTML = "";
  shown.forEach(function (row) {
    // 맨 뒤가 가장 비싼 곳
    priceBars.appendChild(makePriceBar(row, shown[shown.length - 1].perMl));
  });
  shownUnknown.forEach(function (offer) {
    priceBars.appendChild(makeUnknownItem(offer));
  });
}

// 결과가 나온 뒤 칸을 고치면 결과도 바로 바뀜 (보이는 결과와 저장되는 내용이 늘 같게)
function refreshPriceResult() {
  if (!priceResult.hidden) renderPriceResult();
}


// ----- 제품에 연결해 저장하기 -----

// 제품에 저장된 가격 비교. 없거나 모양이 이상하면 null
function pricesOf(product) {
  const saved = product && product.prices;
  return saved && Array.isArray(saved.offers) && saved.offers.length > 0 &&
    saved.offers.every(isPriceOffer) ? saved : null;
}

// 저장한 가격 비교 목록 (최근에 저장한 것이 위로)
function renderSavedPrices() {
  const products = loadProducts().filter(pricesOf).sort(function (a, b) {
    return String(b.prices.savedAt).localeCompare(String(a.prices.savedAt));
  });
  document.getElementById("count-prices").textContent = products.length;
  savedPriceList.innerHTML = "";

  if (products.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "아직 저장한 가격 비교가 없어요.";
    savedPriceList.appendChild(li);
    return;
  }

  products.forEach(function (product) {
    const best = comparePrices(product.prices.offers).find(function (row) {
      return row.isCheapest;
    });
    const needsVolume = unknownVolumeOffers(product.prices.offers).length;
    const li = document.createElement("li");
    const row = document.createElement("div");
    row.className = "product-row";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "product-item";
    button.appendChild(makeSpan("product-name", product.name));
    button.appendChild(makeSpan(
      "product-info",
      best
        ? "공식 중 가장 싼 곳: " + best.offer.store + " · ml당 " + formatAmount(best.perMl) + "원"
        : "공식 판매처의 ml당 가격을 아직 몰라요"
    ));
    button.appendChild(makeSpan(
      "product-info",
      "판매처 " + product.prices.offers.length + "곳" +
      (needsVolume ? " (용량 확인 필요 " + needsVolume + "곳)" : "") +
      (product.prices.savedAt ? " · " + product.prices.savedAt + " 저장" : "")
    ));
    button.addEventListener("click", function () {
      openSavedPrices(product.id);
    });
    row.appendChild(button);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "remove-button";
    removeButton.textContent = "지우기";
    removeButton.setAttribute("aria-label", product.name + " 가격 비교 지우기");
    removeButton.addEventListener("click", function () {
      removePrices(product.id);
    });
    row.appendChild(removeButton);

    li.appendChild(row);
    savedPriceList.appendChild(li);
  });
}

// 제품이나 공식 판매처 목록이 바뀌었을 수 있을 때 (찾기 화면을 열 때, 기기 연동 뒤) 다시 그림.
// 입력한 내용은 건드리지 않음
function refreshPriceScreen() {
  fillProductSelect(priceSaveForm.elements.product); // analysis.js
  renderSavedPrices();
  Array.from(priceRows.children).forEach(updateSellerTag);
  refreshPriceResult();
}

// 저장한 가격 비교를 입력 칸에 넣고 결과 보여 주기
function openSavedPrices(productId) {
  const product = loadProducts().find(function (p) {
    return p.id === productId;
  });
  const saved = pricesOf(product);
  if (!saved) return;

  priceForm.elements.name.value = product.name;
  fillPriceRows(saved.offers);
  priceSaveForm.elements.product.value = product.id;
  renderPriceResult();
  priceResult.scrollIntoView();
}

// 다른 화면(오늘 화면의 소진 카드 등)에서 이 제품의 가격 비교로 바로 가기
// 저장한 비교가 있으면 그것을 열고, 없으면 제품명을 채운 빈 비교를 연다.
function openPriceForProduct(productId) {
  const product = loadProducts().find(function (p) {
    return p.id === productId;
  });
  if (!product) return;
  showScreen("screen-search"); // 안에서 제품 선택 칸도 다시 채움
  showSearchPanel("price");
  if (pricesOf(product)) {
    openSavedPrices(productId);
    return;
  }
  if (priceForm.elements.name.value.trim() !== product.name) {
    // 다른 제품을 비교하던 칸이 남아 있으면 비움
    fillPriceRows([{}, {}]);
    priceResult.hidden = true;
  }
  priceForm.elements.name.value = product.name;
  priceSaveForm.elements.product.value = product.id;
  window.scrollTo(0, 0);
}

// 제품은 그대로 두고 가격 비교만 지움
function removePrices(productId) {
  const products = loadProducts();
  const product = products.find(function (p) {
    return p.id === productId;
  });
  if (!product) return;
  if (!confirm("'" + product.name + "'의 가격 비교를 지울까요? 제품은 그대로 남아요.")) return;
  delete product.prices;
  saveProducts(products);
  renderProducts(); // 제품 카드가 옛 내용을 기억하고 있지 않게 새로 그림
  refreshPriceScreen();
}


// ----- 버튼 -----

// "+ 판매처 추가" 버튼
document.getElementById("price-add-button").addEventListener("click", function () {
  const row = addPriceRow();
  refreshPriceResult();
  row.querySelector("[name=store]").focus();
});

// "네이버 쇼핑에서 찾기" 버튼: 제품명으로 검색한 화면을 새 창으로 엶
// (네이버 쇼핑 검색 API는 2026년 7월 31일에 끝나서, 검색 결과를 앱이 직접 받아 올 수는 없음)
document.getElementById("naver-button").addEventListener("click", function () {
  const input = priceForm.elements.name;
  const name = input.value.trim();
  if (!name) {
    input.value = "";
    input.reportValidity();
    return;
  }
  window.open(
    "https://search.shopping.naver.com/search/all?query=" + encodeURIComponent(name),
    "_blank", "noopener"
  );
});

// "비교하기" 버튼 (빈 필수 칸이 있으면 브라우저가 먼저 알려 줌)
priceForm.addEventListener("submit", function (event) {
  event.preventDefault();
  // 판매처에 띄어쓰기만 넣은 경우
  const blank = Array.from(priceRows.querySelectorAll("[name=store]")).find(function (input) {
    return !input.value.trim();
  });
  if (blank) {
    blank.value = "";
    blank.focus();
    return;
  }

  // 같은 이름의 제품이 있으면 미리 골라 두고, 없으면 직접 고르게 비움
  const name = plainName(priceForm.elements.name.value);
  const same = loadProducts().find(function (p) {
    return plainName(p.name) === name;
  });
  priceSaveForm.elements.product.value = same ? same.id : "";
  renderPriceResult();
  priceResult.scrollIntoView();
});

priceForm.addEventListener("input", refreshPriceResult);

// "공식만 보기" 켜고 끄기
officialOnly.addEventListener("change", refreshPriceResult);

// "이 제품에 가격 저장" 버튼
priceSaveForm.addEventListener("submit", function (event) {
  event.preventDefault();
  if (!priceForm.reportValidity()) return; // 덜 채운 판매처가 있으면 그 칸을 알려 줌
  const offers = readPriceRows();
  if (!offers.every(isPriceOffer)) {
    priceSaveNote.textContent = "판매처 이름이 빈 칸이 있어요. 채우거나 빼 주세요.";
    return;
  }

  const products = loadProducts();
  const product = products.find(function (p) {
    return p.id === priceSaveForm.elements.product.value;
  });
  if (!product) return;

  const old = pricesOf(product);
  if (old && JSON.stringify(old.offers) !== JSON.stringify(offers) &&
    !confirm("'" + product.name + "'에 이미 저장한 가격 비교가 있어요. 지금 것으로 바꿀까요?")) {
    return;
  }
  product.prices = { offers: offers, savedAt: todayString() };
  saveProducts(products);
  renderProducts();
  refreshPriceScreen();
  priceSaveNote.textContent = "'" + product.name + "'에 저장했어요.";
});

// 처음엔 빈 판매처 칸 두 개
addPriceRow();
addPriceRow();
refreshPriceScreen();
