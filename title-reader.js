// =====================================================
// ===== 상품명에서 용량 읽기 =====
// =====================================================
// 쇼핑몰 상품명에서 본품과 증정 용량(ml)을 읽는다. 가격 비교(price.js)에서 쓴다.
//   "수분 크림 50ml 기획 (+20ml 증정)" → 본품 50, 증정 20
//   "수분 크림 50ml 1+1"               → 본품 50, 증정 50
//   "수분 크림 50ml x 2개"             → 본품 100, 증정 0
//
// 틀리게 읽으면 엉뚱한 곳이 싸 보이므로, 뜻이 두 가지로 읽히면 짐작하지 않고 "못 읽음"으로 둔다.

// 용량 뒤에 오면 개수로 보는 단위 ("3개월"은 개수가 아님)
const COUNT_UNIT = "(?:개입|개(?!월)|병|입|통|팩|박스|세트|set|ea)";
const GIFT_WORDS = /증정|사은품|추가|덤|더\s*드/;
// 증정 용량 옆에 있어도 "다른 제품"으로 보지 않는 말
const PLAIN_WORDS = /추가증정|증정품?|사은품|추가|덤|리필|미니어처|미니|본품|정품|동일|대용량|소용량|용량|기획세트|기획|세트|구성|한정|특별|단독|휴대용|여행용|올리브영|더|총/g;

// 글자 모양을 하나로 맞추고, 용량으로 헷갈릴 숫자(SPF50+, PA++++)는 지움
function tidyTitle(title) {
  return String(title || "").normalize("NFKC").toLowerCase()
    .replace(/(\d),(?=\d{3}(?!\d))/g, "$1") // 1,000ml → 1000ml
    .replace(/[×✕✖*]/g, "x")
    .replace(/밀리리터|밀리(?!언)/g, "ml").replace(/(\d)\s*리터/g, "$1l")
    .replace(/(ml|l)x(?=\s*\d)/g, "$1 x") // 50mlx2 → 50ml x2
    .replace(/spf\s*\d*\s*\+*/g, " ")
    .replace(/pa\s*\++/g, " ");
}

// 용량이 적힌 곳을 모두 찾음: [{ ml, start, end }]
function findSizes(text) {
  return Array.from(text.matchAll(/(\d+(?:\.\d+)?)\s*(ml|l)(?![a-z])/g)).map(function (match) {
    return {
      ml: Number(match[1]) * (match[2] === "l" ? 1000 : 1),
      start: match.index,
      end: match.index + match[0].length,
    };
  });
}

// 소수점 계산 오차 없애기 (예: 1.1 × 3 = 3.3000000000000003)
function tidyNumber(number) {
  return Math.round(number * 100) / 100;
}

// 증정 용량 옆에 다른 제품 이름이 있는지. head(본품 이름)에 나온 말은 같은 제품으로 봄
function hasOtherProduct(words, head) {
  return words.replace(PLAIN_WORDS, " ").split(/[^a-z가-힣]+/).some(function (word) {
    return word && !head.includes(word);
  });
}

// 상품명 → { volume: 본품, bonus: 증정, note: 화면에 보여 줄 설명 }
// 못 읽으면 volume이 0이고 note에 이유가 들어 있음
function readTitle(title) {
  const fail = function (reason) {
    return { volume: 0, bonus: 0, note: reason };
  };
  let text = tidyTitle(title);

  // "50ml+20ml (총 70ml)"의 총 용량은 두 번 세지 않게 지움
  const withoutTotal = text.replace(/(?:총|합계|total)\s*(?:용량)?\s*:?\s*\d+(?:\.\d+)?\s*(?:ml|l)(?![a-z])/g, " ");
  if (findSizes(withoutTotal).length > 0) text = withoutTotal;

  // 1+1, 2+1 행사. 자리를 띄어쓰기로 바꿔서 뒤의 "+" 계산과 섞이지 않게 함
  if (/(?<!\d)\d\s*\+\s*\d\s*\+\s*\d(?!\d*(?:\.\d+)?\s*m?l)/.test(text)) {
    return fail("행사 구성이 복잡해서 읽지 못했어요.");
  }
  let deal = null;
  text = text.replace(/(?<![\d.])(\d)\s*\+\s*(\d)(?![\d.]|\s*(?:ml|l|k?g)(?![a-z]))/g, function (all, buy, free) {
    deal = deal || { buy: Number(buy), free: Number(free) };
    return " ".repeat(all.length);
  });

  let sizes = findSizes(text);
  if (sizes.length === 0) {
    return fail(/\d\s*k?g(?![a-z])/.test(text)
      ? "ml가 아니라 g으로 적혀 있어요. 모든 판매처가 g이면 g 숫자를 적어도 돼요."
      : "상품명에 용량(ml)이 없어요.");
  }
  if (/[2-9]\s*종/.test(text)) return fail("여러 제품이 든 세트 같아요.");

  // ----- 첫 용량은 본품, 나머지는 증정인지 확인 -----
  const head = text.slice(0, sizes[0].start);
  const extra = []; // 다른 제품으로 보여서 뺀 증정
  const gifts = [];
  for (let i = 1; i < sizes.length; i++) {
    const between = text.slice(sizes[i - 1].end, sizes[i].start);
    const tail = text.slice(sizes[i].end, i + 1 < sizes.length ? sizes[i + 1].start : text.length);
    if (between.includes("+") || GIFT_WORDS.test(between) || GIFT_WORDS.test(tail)) {
      // 용량 앞의 말과, "30ml 토너 증정"처럼 용량과 "증정" 사이의 말을 살펴봄
      const before = between.slice(Math.max(between.lastIndexOf("+"), between.lastIndexOf("(")) + 1);
      const gift = tail.split("+")[0].match(/^(.*?)(?:증정|사은품)/);
      sizes[i].isOther = hasOtherProduct(before + " " + (gift ? gift[1].replace(/\d+\s*[a-z가-힣]+/g, " ") : ""), head);
      (sizes[i].isOther ? extra : gifts).push(sizes[i]);
    } else if (sizes[i].ml !== sizes[0].ml) {
      return fail("용량이 여러 개 적혀 있어요. 고른 옵션의 용량을 적어 주세요.");
    } // 똑같은 용량을 두 번 적은 것은 한 번만 셈
  }

  // ----- 개수 읽기 -----
  // "x 2", "x 2개", "2개", "2개입". 1개는 셀 필요가 없어서 뺌
  const counts = Array.from(text.matchAll(
    new RegExp("x\\s*(\\d+)(?![\\d.]|\\s*m?l)|(?<![\\d.])(\\d+)\\s*" + COUNT_UNIT, "g")
  )).map(function (match) {
    return { number: Number(match[1] || match[2]), start: match.index, end: match.index + match[0].length };
  }).filter(function (count) {
    return count.number > 1;
  });

  let mainCount = 1;
  for (const count of counts) {
    const owner = sizes.filter(function (size) {
      return size.end <= count.start;
    }).pop() || sizes[0];
    const gap = count.start > owner.end ? text.slice(owner.end, count.start) : "";
    const isGift = gifts.includes(owner) || extra.includes(owner);

    if (isGift) {
      // "50ml+20ml 2개"는 전체가 2개인지 증정만 2개인지 알 수 없음.
      // "(+10ml x 2)"처럼 괄호 안이거나 "2개 증정"이면 증정만 2개
      const fromMain = text.slice(sizes[0].end, count.start);
      const inBracket = fromMain.lastIndexOf("(") > fromMain.lastIndexOf(")");
      const saysGift = /^[^+()]*(?:증정|사은품)/.test(text.slice(count.end));
      if (gap.trim() || (!inBracket && !saysGift)) {
        return fail("몇 개 구성인지 헷갈려요. 본품과 증정 용량을 적어 주세요.");
      }
      owner.count = count.number;
    } else if (gap.includes("+") || GIFT_WORDS.test(gap)) {
      continue; // "50ml + 퍼프 2개": 다른 증정품의 개수
    } else if (mainCount > 1 || (gifts.length > 0 && gap.trim())) {
      return fail("몇 개 구성인지 헷갈려요. 본품과 증정 용량을 적어 주세요.");
    } else {
      mainCount = count.number;
    }
  }

  // "10매 23ml"는 한 장에 23ml인지 전부 23ml인지 알 수 없음 ("23ml x 10매"는 위에서 읽음)
  const sheets = text.replace(/x\s*\d+\s*(?:매|장)/g, " ").split("+")[0].match(/(\d+)\s*(?:매|장)(?![가-힣])/);
  if (sheets && Number(sheets[1]) > 1) {
    return fail("한 장 용량인지 전체 용량인지 알 수 없어요. 전체 용량을 적어 주세요.");
  }

  // ----- 계산 -----
  const main = sizes[0].ml;
  let volume = main * mainCount;
  let bonus = gifts.reduce(function (sum, gift) {
    return sum + gift.ml * (gift.count || 1);
  }, 0);

  if (deal) {
    const alreadyListed = mainCount === 1 && gifts.length + 1 === deal.buy + deal.free &&
      gifts.every(function (gift) {
        return gift.ml === main && !gift.count;
      });
    // "50ml+50ml (1+1)"은 이미 다 적은 것이라 또 곱하지 않음
    if (!alreadyListed && (gifts.length > 0 || mainCount > 1)) {
      return fail("행사 구성이 헷갈려요. 본품과 증정 용량을 적어 주세요.");
    }
    volume = main * deal.buy;
    bonus = main * deal.free;
  } else if (gifts.length === 0 && mainCount === 1 &&
    /(더블|듀오|트윈|트리플)\s*(기획|세트|구성|팩)/.test(text)) {
    return fail("몇 개 구성인지 적혀 있지 않아요.");
  }

  volume = tidyNumber(volume);
  bonus = tidyNumber(bonus);
  if (volume <= 0) return fail("상품명에 용량(ml)이 없어요.");

  let note = "본품 " + volume + "ml" + (bonus ? " + 증정 " + bonus + "ml" : "") + "로 읽었어요. 다르면 고쳐 주세요.";
  if (extra.length > 0) {
    note += " 증정 " + extra.map(function (size) {
      return size.ml + "ml";
    }).join(", ") + "는 다른 제품 같아서 뺐어요.";
  } else if (!bonus && mainCount === 1 && text.includes("기획")) {
    note += " 기획 구성은 상품명에 없으니 증정이 있는지 확인해 주세요.";
  }
  return { volume: volume, bonus: bonus, note: note };
}
