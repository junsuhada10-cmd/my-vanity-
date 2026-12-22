// =====================================================
// ===== 찾기 · 성분 분석 =====
// =====================================================
// 붙여 넣은 전성분 글을 쉼표로 나눠 번호를 매기고, 세 가지를 짐작해서 보여 준다.
//   1) 페녹시에탄올·향료 아래는 "1% 이하 추정" 구역
//   2) 홍보 성분(시카, 레티놀 등)이 몇 번째이고 1% 선 위인지 아래인지
//   3) 1~5번은 "이 제품의 대부분"
// 전성분은 많이 든 순서로 적기 때문에 가능한 짐작이고, 정확한 함량은 아니다.
//
// 저장: 화장품 기록(products) 안에 analysis라는 칸으로 넣는다.
//   { ingredients: 전성분 글, promos: 홍보 성분 글, savedAt: 저장한 날짜 }
//   제품에 딸린 기록이라 내보내기·기기 연동에 저절로 함께 들어간다.
//   결과는 저장하지 않고, 열 때마다 글을 다시 나눠서 만든다.

const TOP_COUNT = 5; // "이 제품의 대부분"으로 묶을 개수

// 1% 선의 기준이 되는 성분 (이 글자가 들어 있으면 기준으로 봄. 띄어쓰기 없이 소문자로 적기)
const ONE_PERCENT_MARKERS = [
  "페녹시에탄올", "phenoxyethanol",
  "향료", "fragrance", "parfum", "perfume",
];

// 홍보할 때 쓰는 이름과 전성분에 적히는 이름이 다른 성분 표
// (예: "시카"는 전성분에 "병풀추출물"로 적힌다)
// names: 내가 입력하는 이름 / finds: 전성분에서 찾을 글자. 띄어쓰기·"-" 없이 소문자로 적기
// 표에 없는 이름은 입력한 글자 그대로 찾는다.
const PROMO_ALIASES = [
  { names: ["시카", "cica", "센텔라", "centella"],
    finds: ["병풀", "센텔라", "마데카", "아시아티코사이드", "아시아틱애씨드",
      "centella", "madecass", "asiaticoside", "asiaticacid"] },
  { names: ["레티놀", "비타민a", "retinol"],
    finds: ["레티놀", "레티닐", "레티날", "레틴알", "레티노", "retinol", "retinyl", "retinal", "retino"] },
  { names: ["레티날", "레틴알", "retinal"], finds: ["레티날", "레틴알", "retinal"] },
  { names: ["비타민c", "vitaminc"],
    finds: ["아스코빅", "아스코빌", "아스코베이트", "아스코르", "ascorb"] },
  { names: ["비타민e", "vitamine"], finds: ["토코페", "토코트리", "tocophe", "tocotri"] },
  { names: ["나이아신", "나이아신아마이드", "니아신아마이드", "비타민b3", "niacinamide"],
    finds: ["나이아신아마이드", "니아신아마이드", "niacinamide"] },
  { names: ["판테놀", "비타민b5", "panthenol"], finds: ["판테놀", "panthenol"] },
  { names: ["히알루론산", "히알루론", "하이알루론산", "하이알루로닉애씨드", "hyaluronicacid"],
    finds: ["하이알루", "히알루", "hyaluron"] },
  { names: ["세라마이드", "ceramide"], finds: ["세라마이드", "ceramide"] },
  { names: ["콜라겐", "collagen"], finds: ["콜라겐", "collagen"] },
  { names: ["펩타이드", "펩티드", "peptide"], finds: ["펩타이드", "펩티드", "peptide"] },
  { names: ["aha", "아하"],
    finds: ["글라이콜릭애씨드", "락틱애씨드", "만델릭애씨드", "glycolicacid", "lacticacid", "mandelicacid"] },
  { names: ["bha", "바하", "살리실산"],
    finds: ["살리실릭애씨드", "베타인살리실레이트", "salicylicacid", "betainesalicylate"] },
  { names: ["pha", "파하"],
    finds: ["글루코노락톤", "락토바이오닉애씨드", "gluconolactone", "lactobionicacid"] },
  { names: ["티트리", "teatree"], finds: ["티트리", "teatree", "melaleucaalternifolia"] },
  { names: ["녹차", "greentea"], finds: ["녹차", "카멜리아시넨시스", "camelliasinensis"] },
  { names: ["어성초"], finds: ["어성초", "약모밀", "houttuynia"] },
  { names: ["글루타치온", "글루타티온", "glutathione"], finds: ["글루타치온", "글루타티온", "glutathione"] },
  { names: ["스쿠알란", "squalane"], finds: ["스쿠알란", "스쿠알레인", "squalane"] },
  { names: ["pdrn", "연어"],
    finds: ["pdrn", "디엔에이", "폴리데옥시리보뉴클레오타이드", "sodiumdna"] },
  { names: ["트라넥삼산"], finds: ["트라넥삼산", "트라넥사믹애씨드", "tranexamicacid"] },
  { names: ["아젤라산"], finds: ["아젤라산", "아젤라익애씨드", "azelaicacid"] },
];

const analysisForm = document.getElementById("analysis-form");
const analysisResult = document.getElementById("analysis-result");
const analysisTitle = document.getElementById("analysis-title");
const analysisPromos = document.getElementById("analysis-promos");
const analysisLineNote = document.getElementById("analysis-line-note");
const analysisList = document.getElementById("analysis-list");
const analysisSaveForm = document.getElementById("analysis-save-form");
const analysisSaveNote = document.getElementById("analysis-save-note");
const savedAnalysisList = document.getElementById("saved-analysis-list");
const productAnalysisButton = document.getElementById("product-analysis-button");


// ----- 글 나누기 -----

// 여는 괄호의 짝이 되는 닫는 괄호 위치. 짝이 없으면 -1
function findCloseBracket(text, start) {
  let depth = 0;
  for (let i = start; i < text.length; i++) {
    if ("([".includes(text[i])) depth++;
    if (")]".includes(text[i])) depth--;
    if (depth === 0) return i;
  }
  return -1;
}

// 쉼표로 나누기. 단, 성분 이름 안에 있는 쉼표에서는 나누지 않음
//   - 괄호 안: "향료(리날룰, 리모넨)"
//   - 숫자로 시작하는 이름: "1,2-헥산다이올"
//   - 큰 숫자: "병풀추출물 10,000ppm"
function splitByComma(text) {
  const items = [];
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const letter = text[i];
    if ("([".includes(letter)) {
      const close = findCloseBracket(text, i);
      if (close !== -1) {
        current += text.slice(i, close + 1);
        i = close;
        continue;
      }
    }
    if (letter === ",") {
      const rest = text.slice(i + 1);
      const inName = /^[\d,\s]*\d\s*$/.test(current) && /^\s*\d+\s*[,-]/.test(rest);
      const inNumber = /\d$/.test(current) && /^\d{3}\s*(ppm|ppb)/i.test(rest);
      if (!inName && !inNumber) {
        items.push(current);
        current = "";
        continue;
      }
    }
    current += letter;
  }
  items.push(current);

  return items.map(function (item) {
    return item.replace(/\s+/g, " ").trim().replace(/\.$/, "").trim();
  }).filter(Boolean);
}

// 전성분 글 → 성분 이름 목록
function parseIngredients(text) {
  const cleaned = String(text || "")
    .replace(/[，、]/g, ",").replace(/（/g, "(").replace(/）/g, ")")
    // 맨 앞의 "전성분:", "[전성분]" 같은 제목은 뺌
    .replace(/^\s*[[(<【]?\s*(전\s*성분|모든\s*성분|ingredients?)\s*[\])>】]?\s*[:：]?\s*/i, "")
    .trim();
  const lines = cleaned.split(/\n/).filter(function (line) {
    return line.trim();
  });
  // 보통은 줄바꿈을 띄어쓰기로 봄. 쉼표 없이 한 줄에 하나씩 적은 글이면 줄마다 나눔
  const items = splitByComma(lines.join(" "));
  return items.length < lines.length ? splitByComma(lines.join(",")) : items;
}

// 비교하기 쉽게: 소문자로, 띄어쓰기와 "-" 없애기, 애시드 = 애씨드
function plainName(text) {
  return String(text).toLowerCase().replace(/[\s-]/g, "").replace(/애시드/g, "애씨드");
}

function hasAny(name, words) {
  const plain = plainName(name);
  return words.some(function (word) {
    return plain.includes(word);
  });
}

// 성분 사전(ingredients.js)에서 찾을 때 쓰는 이름: 괄호 안 글자와 뒤에 붙은 함량(2%, 100ppm)도 뺌
function dictionaryKey(text) {
  return plainName(
    String(text)
      .replace(/\([^()]*\)|\[[^\[\]]*\]/g, "")
      .replace(/\s+[\d.,]+\s*(%|ppm|ppb)\s*$/i, "")
      .replace(/\*/g, "")
  );
}

// 이름(다른 이름 포함) → 사전 항목
const ingredientDictionary = new Map();
INGREDIENTS.forEach(function (entry) {
  [entry.name].concat(entry.others).forEach(function (name) {
    ingredientDictionary.set(dictionaryKey(name), entry);
  });
});

// 이름이 똑같은 것만 찾음 (글자 일부만 같은 다른 성분의 설명이 나오지 않게). 없으면 undefined
function findIngredient(name) {
  return ingredientDictionary.get(dictionaryKey(name));
}

// 전성분 글 + 홍보 성분 글 → 분석 결과
// markerIndex: 1% 선 기준 성분이 몇 번째인지 (0부터 셈, 없으면 -1)
// promos: [{ name: "시카", indexes: [6, 9] }]
function analyzeIngredients(ingredientText, promoText) {
  const items = parseIngredients(ingredientText);
  const markerIndex = items.findIndex(function (item) {
    return hasAny(item, ONE_PERCENT_MARKERS);
  });

  const names = Array.from(new Set(splitByComma(
    String(promoText || "").replace(/[，、\n]/g, ",")
  )));
  const promos = names.map(function (name) {
    const plain = plainName(name);
    const alias = PROMO_ALIASES.find(function (row) {
      return row.names.includes(plain);
    });
    const words = alias ? alias.finds : [plain];
    const indexes = [];
    items.forEach(function (item, index) {
      if (plain && hasAny(item, words)) indexes.push(index);
    });
    return { name: name, indexes: indexes };
  });

  return { items: items, markerIndex: markerIndex, promos: promos };
}


// ----- 결과 그리기 -----

function makeSpan(className, text) {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

// 결과 옆에 붙는 "추정" 표시
function makeEstimateTag() {
  return makeSpan("estimate-tag", "추정");
}

// 1% 선 위인지 아래인지
function lineSideText(index, markerIndex) {
  if (markerIndex === -1) return "1% 선을 알 수 없음";
  if (index === markerIndex) return "1% 선 기준 성분";
  return index < markerIndex ? "1% 선 위" : "1% 선 아래";
}

function makePromoItem(promo, result) {
  const li = document.createElement("li");
  li.className = "promo-item";
  const head = document.createElement("p");
  head.appendChild(makeSpan("product-name", promo.name));
  head.appendChild(makeEstimateTag());
  li.appendChild(head);

  if (promo.indexes.length === 0) {
    li.appendChild(makeSpan("product-info", "전성분에서 찾지 못했어요. 다른 이름으로 적혀 있을 수도 있어요."));
    return li;
  }
  li.classList.add("is-found");
  promo.indexes.forEach(function (index) {
    li.appendChild(makeSpan(
      "product-info",
      result.items.length + "개 중 " + (index + 1) + "번째 · " +
      lineSideText(index, result.markerIndex) + " (" + result.items[index] + ")"
    ));
  });
  return li;
}

// 성분을 누르면 아래에 펼쳐지는 설명. 사전에 비워 둔 항목은 보여 주지 않음
function fillIngredientDetail(detail, name) {
  const entry = findIngredient(name);
  const addLine = function (label, value) {
    if (!value) return;
    const line = document.createElement("p");
    if (label) {
      const strong = document.createElement("strong");
      strong.textContent = label + " ";
      line.appendChild(strong);
    }
    line.appendChild(document.createTextNode(value));
    detail.appendChild(line);
  };

  if (!entry) {
    addLine("", "아직 성분 사전에 없는 성분이에요.");
    return;
  }
  addLine("", entry.description);
  addLine("역할", entry.roles.join(", "));
  // 전성분에 다른 이름으로 적혀 있었으면 사전의 대표 이름도 함께 보여 줌
  const names = [entry.name].concat(entry.others).filter(function (other) {
    return dictionaryKey(other) !== dictionaryKey(name);
  });
  addLine("다른 이름", names.join(", "));
  if (entry.amount) {
    addLine("기능성 고시 함량", entry.amount + " (" + entry.amountFor + ")");
    addLine("", "기능성 제품으로 인정받는 기준이에요. 이 제품에 그만큼 들었다는 뜻은 아니에요.");
  }
}

function makeIngredientItem(result, index) {
  const li = document.createElement("li");
  li.className = "ingredient";
  if (result.markerIndex !== -1 && index > result.markerIndex) li.classList.add("is-low");

  // 줄 전체가 버튼: 누르면 설명이 펼쳐지고, 다시 누르면 접힘
  const button = document.createElement("button");
  button.type = "button";
  button.className = "ingredient-button";
  button.setAttribute("aria-expanded", "false");
  button.appendChild(makeSpan("step-number", index + 1));
  const text = makeSpan("step-text", "");
  text.appendChild(makeSpan("ingredient-name", result.items[index]));

  const promoNames = result.promos.filter(function (promo) {
    return promo.indexes.includes(index);
  }).map(function (promo) {
    return promo.name;
  });
  if (promoNames.length) {
    li.classList.add("is-promo");
    text.appendChild(makeSpan(
      "product-info",
      "홍보 성분: " + promoNames.join(", ") + " · " + lineSideText(index, result.markerIndex)
    ));
  }
  if (index === result.markerIndex) {
    text.appendChild(makeSpan("product-info", "1% 선을 그은 기준"));
  }
  button.appendChild(text);
  const arrow = makeSpan("ingredient-arrow", "▾");
  arrow.setAttribute("aria-hidden", "true");
  button.appendChild(arrow);

  const detail = document.createElement("div");
  detail.className = "ingredient-detail";
  detail.hidden = true;
  fillIngredientDetail(detail, result.items[index]);
  button.addEventListener("click", function () {
    detail.hidden = !detail.hidden;
    button.setAttribute("aria-expanded", String(!detail.hidden));
  });

  li.appendChild(button);
  li.appendChild(detail);
  return li;
}

// start번째부터 end번째 앞까지를 제목과 함께 한 묶음으로
function makeIngredientGroup(result, title, start, end, className) {
  const group = document.createElement("section");
  group.className = "ingredient-group " + className;
  const heading = document.createElement("h3");
  heading.className = "ingredient-heading";
  heading.appendChild(makeSpan("", title));
  heading.appendChild(makeEstimateTag());
  group.appendChild(heading);

  const list = document.createElement("ol");
  list.className = "ingredient-list";
  for (let i = start; i < end; i++) {
    // 기준 성분 바로 아래에 점선
    if (result.markerIndex !== -1 && i === result.markerIndex + 1) {
      const line = document.createElement("li");
      line.className = "one-percent-line";
      line.appendChild(makeSpan("", "여기 아래는 1% 이하"));
      line.appendChild(makeEstimateTag());
      list.appendChild(line);
    }
    list.appendChild(makeIngredientItem(result, i));
  }
  group.appendChild(list);
  return group;
}

function lineNoteText(result) {
  if (result.markerIndex === -1) {
    return "페녹시에탄올이나 향료가 없어서 1% 선을 그을 수 없어요.";
  }
  const name = (result.markerIndex + 1) + "번 '" + result.items[result.markerIndex] + "'";
  if (result.markerIndex === result.items.length - 1) {
    return "1% 선의 기준인 " + name + " 성분이 맨 끝이라 그 아래 성분이 없어요.";
  }
  return "1% 선은 " + name + " 바로 아래에 그었어요.";
}

// 지금 입력 칸의 글로 결과를 그림. 성분이 하나도 없으면 결과를 숨기고 false
function renderAnalysis() {
  const f = analysisForm.elements;
  const result = analyzeIngredients(f.ingredients.value, f.promos.value);
  analysisSaveNote.textContent = "";
  analysisResult.hidden = result.items.length === 0;
  if (analysisResult.hidden) return false;

  analysisTitle.textContent = f.name.value.trim() || "이름 없는 제품";

  analysisPromos.innerHTML = "";
  if (result.promos.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "홍보 성분을 입력하면 몇 번째에 있는지 알려 줘요.";
    analysisPromos.appendChild(li);
  }
  result.promos.forEach(function (promo) {
    analysisPromos.appendChild(makePromoItem(promo, result));
  });

  analysisLineNote.textContent = lineNoteText(result);

  const total = result.items.length;
  const topEnd = Math.min(TOP_COUNT, total);
  analysisList.innerHTML = "";
  analysisList.appendChild(makeIngredientGroup(
    result, "이 제품의 대부분 (1~" + topEnd + "번)", 0, topEnd, "is-top"
  ));
  if (total > topEnd) {
    analysisList.appendChild(makeIngredientGroup(
      result, "나머지 성분 (" + (topEnd + 1) + "번부터)", topEnd, total, ""
    ));
  }
  return true;
}


// ----- 제품에 연결해 저장하기 -----

// 제품에 저장된 분석. 없거나 모양이 이상하면 null
function analysisOf(product) {
  const saved = product && product.analysis;
  return saved && typeof saved.ingredients === "string" && saved.ingredients ? saved : null;
}

// 연결할 제품 선택 칸 채우기 (고르던 제품은 그대로 둠)
function fillProductSelect(select) {
  const chosen = select.value;
  const products = loadProducts().sort(function (a, b) {
    // 지금 쓰는 것 먼저, 그다음 최근에 등록한 것 먼저
    return (b.status === "using") - (a.status === "using") || b.createdAt - a.createdAt;
  });

  select.innerHTML = "";
  const first = document.createElement("option");
  first.value = "";
  first.textContent = products.length ? "제품을 골라 주세요" : "내 화장품에 제품을 먼저 추가해 주세요";
  select.appendChild(first);
  products.forEach(function (product) {
    const option = document.createElement("option");
    option.value = product.id;
    option.textContent = (product.brand ? product.brand + " " : "") + product.name +
      (product.status === "using" ? "" : " (예전에 쓴 것)");
    select.appendChild(option);
  });
  select.value = products.some(function (p) {
    return p.id === chosen;
  }) ? chosen : "";
}

// 저장한 분석 목록 (최근에 저장한 것이 위로)
function renderSavedAnalyses() {
  const products = loadProducts().filter(analysisOf).sort(function (a, b) {
    return String(b.analysis.savedAt).localeCompare(String(a.analysis.savedAt));
  });
  document.getElementById("count-analyses").textContent = products.length;
  savedAnalysisList.innerHTML = "";

  if (products.length === 0) {
    const li = document.createElement("li");
    li.className = "empty";
    li.textContent = "아직 저장한 분석이 없어요.";
    savedAnalysisList.appendChild(li);
    return;
  }

  products.forEach(function (product) {
    const li = document.createElement("li");
    const row = document.createElement("div");
    row.className = "product-row";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "product-item";
    button.appendChild(makeSpan("product-name", product.name));
    button.appendChild(makeSpan(
      "product-info",
      "성분 " + parseIngredients(product.analysis.ingredients).length + "개" +
      (product.analysis.savedAt ? " · " + product.analysis.savedAt + " 저장" : "")
    ));
    button.addEventListener("click", function () {
      openSavedAnalysis(product.id);
    });
    row.appendChild(button);

    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "remove-button";
    removeButton.textContent = "지우기";
    removeButton.setAttribute("aria-label", product.name + " 성분 분석 지우기");
    removeButton.addEventListener("click", function () {
      removeAnalysis(product.id);
    });
    row.appendChild(removeButton);

    li.appendChild(row);
    savedAnalysisList.appendChild(li);
  });
}

// 제품이 바뀌었을 수 있을 때 (찾기 화면을 열 때, 기기 연동 뒤) 다시 그림. 입력 칸은 건드리지 않음
function refreshAnalysisScreen() {
  fillProductSelect(analysisSaveForm.elements.product);
  fillProductSelect(document.getElementById("ai-save-form").elements.product); // AI 요약 저장 칸
  renderSavedAnalyses();
}

// 저장한 분석을 입력 칸에 넣고 결과 보여 주기
function openSavedAnalysis(productId) {
  const product = loadProducts().find(function (p) {
    return p.id === productId;
  });
  const saved = analysisOf(product);
  if (!saved) return;

  showScreen("screen-search"); // 안에서 제품 선택 칸도 다시 채움
  showSearchPanel("analysis"); // 가격 비교 탭을 보던 중이었을 수 있음 (price.js)
  const f = analysisForm.elements;
  f.name.value = product.name;
  f.ingredients.value = saved.ingredients;
  f.promos.value = typeof saved.promos === "string" ? saved.promos : "";
  analysisSaveForm.elements.product.value = product.id;
  clearAiSummary(); // 앞 제품의 AI 요약이 남지 않게 (ai-summary.js)
  if (renderAnalysis()) analysisResult.scrollIntoView();
}

// 제품은 그대로 두고 분석만 지움
function removeAnalysis(productId) {
  const products = loadProducts();
  const product = products.find(function (p) {
    return p.id === productId;
  });
  if (!product) return;
  if (!confirm("'" + product.name + "'의 성분 분석을 지울까요? 제품은 그대로 남아요.")) return;
  delete product.analysis;
  saveProducts(products);
  renderProducts(); // 제품 카드가 옛 내용을 기억하고 있지 않게 새로 그림
  refreshAnalysisScreen();
}

// "분석하기" 버튼
analysisForm.addEventListener("submit", function (event) {
  event.preventDefault();
  if (!renderAnalysis()) {
    // 띄어쓰기나 쉼표만 넣은 경우
    analysisForm.elements.ingredients.value = "";
    analysisForm.elements.ingredients.focus();
    return;
  }
  // 같은 이름의 제품이 있으면 미리 골라 두고, 없으면 직접 고르게 비움
  const name = plainName(analysisForm.elements.name.value);
  const same = loadProducts().find(function (p) {
    return plainName(p.name) === name;
  });
  analysisSaveForm.elements.product.value = same ? same.id : "";
  analysisResult.scrollIntoView();
});

// 결과가 나온 뒤 글을 고치면 결과도 바로 바뀜 (보이는 결과와 저장되는 글이 늘 같게)
analysisForm.addEventListener("input", function () {
  if (!analysisResult.hidden) renderAnalysis();
});

// "이 제품에 저장" 버튼
analysisSaveForm.addEventListener("submit", function (event) {
  event.preventDefault();
  const products = loadProducts();
  const product = products.find(function (p) {
    return p.id === analysisSaveForm.elements.product.value;
  });
  if (!product) return;

  const data = {
    ingredients: analysisForm.elements.ingredients.value.trim(),
    promos: analysisForm.elements.promos.value.trim(),
    savedAt: todayString(),
  };
  const old = analysisOf(product);
  if (old && (old.ingredients !== data.ingredients || old.promos !== data.promos) &&
    !confirm("'" + product.name + "'에 이미 저장한 분석이 있어요. 지금 것으로 바꿀까요?")) {
    return;
  }
  product.analysis = data;
  saveProducts(products);
  renderProducts();
  refreshAnalysisScreen();
  analysisSaveNote.textContent = "'" + product.name + "'에 저장했어요.";
});

// 제품 수정 창의 "성분 분석 보기" 버튼
productAnalysisButton.addEventListener("click", function () {
  const id = editingId;
  productDialog.close();
  openSavedAnalysis(id);
});

refreshAnalysisScreen();
