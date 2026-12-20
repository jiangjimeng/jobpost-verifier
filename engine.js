// JobPost Verifier engine — pure functions, no DOM, no network.
// Two layers, both on-device:
//  1) Deterministic claim verification (field extraction + verifiability rules).
//  2) A small multinomial Naive Bayes text classifier (EN/ZH) trained on the
//     curated examples shipped below, used only as a supporting scam signal.
// The go / caution / no-go verdict comes from layer 1, so every decision can
// be explained claim by claim. Nothing leaves the browser.

export const FIELDS = ["company", "pay", "hours", "location", "contact", "requirements", "payDate"];

export const FIELD_LABELS = {
  company: { en: "Company", zh: "公司" },
  pay: { en: "Pay", zh: "薪资" },
  hours: { en: "Hours / schedule", zh: "工时/排班" },
  location: { en: "Location", zh: "地点" },
  contact: { en: "Contact", zh: "联系方式" },
  requirements: { en: "Requirements", zh: "要求" },
  payDate: { en: "Pay date", zh: "发薪日" },
};

const firstMatch = (text, patterns) => {
  for (const re of patterns) {
    const m = text.match(re);
    if (m) return (m[1] ?? m[0]).trim().replace(/[，。；;、\s]+$/, "");
  }
  return null;
};

function extractFields(text) {
  const company = firstMatch(text, [
    /([\u4e00-\u9fa5A-Za-z0-9·]{2,24}(?:有限责任公司|有限公司))/,
    /([\u4e00-\u9fa5A-Za-z0-9·]{2,20}(?:集团|科技|商贸|服务)公司)/,
    /([A-Z][A-Za-z0-9&.'-]*(?:\s+[A-Z][A-Za-z0-9&.'-]*){0,4}\s+(?:LLC|Inc\.?|Ltd\.?|Corp\.?|Company|Group))/,
    /(?:公司|雇主|门店|品牌)[:：]\s*([^\n，。；;]{2,30})/,
    /(?:company|employer)[:：]\s*([^\n,.;]{2,40})/i,
  ]);
  const pay = firstMatch(text, [
    /(时薪\s*\d+(?:\.\d+)?\s*元?(?:\s*[-~至]\s*\d+\s*元?)?)/,
    /(\d+(?:\.\d+)?\s*元\s*\/\s*(?:小时|天|月))/,
    /(月薪\s*\d+(?:\.\d+)?\s*(?:元|k|K)?(?:\s*[-~至]\s*\d+\s*(?:元|k|K)?)?)/,
    /(日结\s*\d+\s*元?)/,
    /(\$\s*\d+(?:\.\d{1,2})?\s*(?:\/\s*(?:hr|hour|day|week|month)|per\s+(?:hour|day|week|month)))/i,
    /(\$\s*\d+(?:,\d{3})?(?:\s*[-–]\s*\$?\d+(?:,\d{3})?)?\s*(?:per\s+month|\/\s*month|monthly)?)/i,
    /(工资面议|薪资面议|面议|pay\s+(?:is\s+)?negotiable)/i,
  ]);
  const hours = firstMatch(text, [
    /(每周\s*\d+\s*(?:天|小时)[^\n，。；;]{0,12})/,
    /(每天\s*\d+\s*(?:小时|h)[^\n，。；;]{0,12})/,
    /(\d+\s*(?:hours?|hrs?)\s*(?:per|\/)\s*(?:week|day))/i,
    /(weekends?\s+only|weekday\s+evenings?|flexible\s+schedule)/i,
    /(时间灵活|可排班|早晚班|周末班)/,
  ]);
  const location = firstMatch(text, [
    /((?:地址|地点|门店地址|工作地点)[:：]?\s*[^\n，。；;]{2,40})/,
    /([\u4e00-\u9fa5]{2,12}(?:街|路|大道|巷)\s*\d+\s*号[^\n，。；;]{0,16})/,
    /(\d{1,6}\s+[A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*\s+(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Boulevard|Blvd\.?)[^\n,.;]{0,30})/,
    /(remote|work\s+from\s+home|远程|居家办公)/i,
    /([\u4e00-\u9fa5]{2,8}(?:区|县|市)(?:[\u4e00-\u9fa5]{0,8})?)/,
  ]);
  const contact = firstMatch(text, [
    /([\w.+-]+@[\w-]+\.[\w.]+)/,
    /(1[3-9]\d{9})/,
    /(到店面谈|到店咨询|in[-\s]person\s+interview|apply\s+in\s+person)/i,
    /(加微信[^\n，。；;]{0,16}|微信[:：]?\s*[\w-]{4,20})/,
    /(WhatsApp[^\n,.;]{0,24}|Telegram[^\n,.;]{0,24})/i,
    /(私信|平台内联系|DM\s+me|message\s+me)/i,
  ]);
  const requirements = firstMatch(text, [
    /((?:要求|任职要求|岗位要求)[:：]?\s*[^\n。；;]{2,60})/,
    /(年满\s*18\s*岁[^\n，。；;]{0,20}|有健康证[^\n，。；;]{0,16}|能按排班到岗)/,
    /((?:requirements?|must\s+have|you\s+have)[:：]?\s*[^\n.;]{2,70})/i,
    /(no\s+experience\s+(?:needed|required)|不需要经验|无经验可)/i,
  ]);
  const payDate = firstMatch(text, [
    /(每月\s*\d{1,2}\s*号?\s*(?:发薪|发工资|结算))/,
    /(次月\s*\d{1,2}\s*号?\s*(?:发薪|发工资)?)/,
    /(paid\s+(?:every\s+)?(?:Friday|Monday|week|two\s+weeks|month)[^\n,.;]{0,20})/i,
    /(payday\s+(?:is\s+)?[^\n,.;]{2,30})/i,
    /(周结|月结|日结)/,
  ]);
  const raw = { company, pay, hours, location, contact, requirements, payDate };
  const fields = {};
  for (const f of FIELDS) fields[f] = { value: raw[f], status: raw[f] ? "present" : "missing" };
  return fields;
}

// Hard red flags: any one of these forces no-go, however complete the rest looks.
const HARD_FLAGS = [
  {
    type: "upfront-fee",
    re: /(押金|保证金|报名费|培训费|入职费|先交[^\n，。；;]{0,8}(?:元|费)|registration\s+fee|training\s+fee|upfront\s+(?:fee|payment)|pay\s+a\s+deposit|security\s+deposit\s+required)/i,
    reasonEn: "Asks the worker to pay before earning. Legitimate employers do not charge for a job.",
    reasonZh: "要求先交钱再挣钱，正规雇主不会向求职者收费。",
  },
  {
    type: "brushing-task",
    re: /(刷单|刷信誉|垫付|返利|做任务返|like\s+and\s+earn|earn\s+by\s+liking|task\s+commission\s+rebate)/i,
    reasonEn: "Brushing / rebate-task pattern: small payouts first, then the deposit disappears.",
    reasonZh: "刷单返利套路：先小额返款建立信任，再卷走垫付款。",
  },
  {
    type: "credential-request",
    re: /(验证码|银行卡号|身份证照片|手持身份证|verification\s+code|send\s+(?:me\s+)?(?:the\s+)?code|bank\s+account\s+details|photo\s+of\s+your\s+id)/i,
    reasonEn: "Requests codes, ID photos or bank details. These enable account takeover, not hiring.",
    reasonZh: "索要验证码/证件照/银行卡信息，这是盗号套路，不是招聘流程。",
  },
  {
    type: "off-platform",
    re: /(加微信|加\s*QQ|微信私聊|站外私聊|WhatsApp|Telegram\s+me|move\s+to\s+(?:WhatsApp|Telegram))/i,
    reasonEn: "Pushes contact off the platform immediately, where there is no record or protection.",
    reasonZh: "立刻把联系拉到站外私聊，脱离平台记录与保护。",
  },
  {
    type: "unrealistic-pay",
    re: /(日结\s*(?:[5-9]\d{2}|\d{4,})\s*元?|月入过万[^\n，。；;]{0,8}(?:轻松|简单|无经验)|轻松月入|earn\s+\$\s*(?:[3-9]\d{2}|\d{4,})\s*(?:per|\/)\s*day)/i,
    reasonEn: "Pay is far above market for the work described, with no verifiable employer behind it.",
    reasonZh: "薪资远超同类工作行情，且背后没有可核验的雇主。",
  },
];

function fieldClaim(field, value, fields) {
  const label = FIELD_LABELS[field].en;
  const vague = /(面议|negotiable|灵活|flexible|私信|DM|message\s+me)/i.test(value);
  switch (field) {
    case "company": {
      const full = /(有限公司|LLC|Inc|Ltd|Corp|Company|Group)/i.test(value);
      return full
        ? { verdict: "verifiable", reasonEn: "Full legal-style company name — can be looked up in a registry.", reasonZh: "公司全称，可在登记信息中核对。" }
        : { verdict: "partial", reasonEn: "A name is given, but not a full legal entity that can be looked up.", reasonZh: "只有名称，不是可查询的完整登记主体。" };
    }
    case "pay": {
      if (vague) return { verdict: "partial", reasonEn: "Pay is negotiable / unstated — nothing concrete to verify.", reasonZh: "薪资面议，没有可核验的具体数字。" };
      const range = /[-~至–]/.test(value);
      if (range && !fields.payDate.value)
        return { verdict: "partial", reasonEn: "Pay range with no pay date — the real amount stays unverifiable.", reasonZh: "只有薪资区间、没有发薪日，实际到手无法核验。" };
      if (fields.payDate.value)
        return { verdict: "verifiable", reasonEn: "Concrete pay figure plus a pay date — both can be confirmed in writing.", reasonZh: "有具体薪资又有发薪日，可书面确认。" };
      return { verdict: "partial", reasonEn: "Concrete pay figure, but no pay date to hold the employer to.", reasonZh: "有薪资数字，但缺发薪日约束。" };
    }
    case "location": {
      const street = /(\d+\s*号|\d{1,6}\s+[A-Z].*(?:Street|Avenue|Road|St|Ave|Rd)|地址|地点[:：])/i.test(value);
      return street
        ? { verdict: "verifiable", reasonEn: "Specific address — the workplace can be visited or mapped.", reasonZh: "有具体地址，可实地或地图核对。" }
        : { verdict: "partial", reasonEn: "Only a broad area / remote claim — no place you can check.", reasonZh: "只有大致区域/远程说法，没有可核对的地点。" };
    }
    case "contact": {
      if (/(私信|DM|message\s+me)/i.test(value))
        return { verdict: "partial", reasonEn: "Platform DM only — no named person, phone, email or storefront.", reasonZh: "只有平台私信，没有具名联系人/电话/邮箱/门店。" };
      if (/(加微信|WhatsApp|Telegram)/i.test(value))
        return { verdict: "unverifiable", reasonEn: "Off-platform chat handle only — identity cannot be checked.", reasonZh: "只有站外聊天账号，身份无法核验。" };
      return { verdict: "verifiable", reasonEn: "Reachable, checkable contact (phone, email or walk-in interview).", reasonZh: "联系方式可达可核（电话/邮箱/到店面谈）。" };
    }
    default:
      return vague
        ? { verdict: "partial", reasonEn: `${label} is stated vaguely.`, reasonZh: `${FIELD_LABELS[field].zh}说法含糊。` }
        : { verdict: "verifiable", reasonEn: `${label} is stated concretely enough to confirm before starting.`, reasonZh: `${FIELD_LABELS[field].zh}写得具体，可在入职前确认。` };
  }
}

// --- On-device Naive Bayes (supporting signal only) ---
const TRAINING = [
  ["scam", "兼职刷单日结 先交押金 返利 加微信 私聊 名额有限 轻松赚钱"],
  ["scam", "registration fee whatsapp telegram deposit earn daily no experience"],
  ["scam", "验证码 银行卡 垫付 做任务返佣金 先交保证金"],
  ["scam", "send verification code bank account details upfront payment task commission"],
  ["scam", "月入过万 轻松简单 无经验 加QQ 私聊 培训费"],
  ["scam", "earn per day from phone like and earn rebate deposit required"],
  ["scam", "招打字员 日结高薪 先交报名费 微信联系"],
  ["scam", "data entry huge pay contact whatsapp pay training fee first"],
  ["legit", "有限公司 门店地址 时薪 每月发薪 到店面谈 排班 要求年满"],
  ["legit", "LLC street address per hour paid every Friday apply in person requirements"],
  ["legit", "招聘兼职 工作地点 联系电话 每周排班 健康证 无需费用"],
  ["legit", "cafe hiring part time schedule hourly pay payday interview store"],
  ["legit", "超市理货 月薪 发薪日 地址 电话 面试 合同"],
  ["legit", "restaurant server hours per week email resume location manager"],
  ["legit", "奶茶店 店员 时薪 每月10号发工资 到店咨询"],
  ["legit", "warehouse associate shift schedule benefits apply online company"],
];

export function tokenize(text) {
  const lower = text.toLowerCase();
  const words = lower.match(/[a-z]{2,}/g) ?? [];
  const cjk = lower.replace(/[^一-鿿]/g, "");
  const bigrams = [];
  for (let i = 0; i + 1 < cjk.length; i++) bigrams.push(cjk.slice(i, i + 2));
  return [...words, ...bigrams];
}

const NB = (() => {
  const counts = { scam: new Map(), legit: new Map() };
  const totals = { scam: 0, legit: 0 };
  const docs = { scam: 0, legit: 0 };
  const vocab = new Set();
  for (const [label, text] of TRAINING) {
    docs[label]++;
    for (const tok of tokenize(text)) {
      vocab.add(tok);
      counts[label].set(tok, (counts[label].get(tok) ?? 0) + 1);
      totals[label]++;
    }
  }
  return { counts, totals, docs, vocabSize: vocab.size };
})();

export function scamSignal(text) {
  const tokens = tokenize(text).filter((t) => NB.counts.scam.has(t) || NB.counts.legit.has(t));
  if (!tokens.length) return 0.5;
  const logP = (label) => {
    let s = Math.log(NB.docs[label] / (NB.docs.scam + NB.docs.legit));
    for (const tok of tokens)
      s += Math.log(((NB.counts[label].get(tok) ?? 0) + 1) / (NB.totals[label] + NB.vocabSize));
    return s;
  };
  const a = logP("scam"), b = logP("legit");
  const max = Math.max(a, b);
  return Math.exp(a - max) / (Math.exp(a - max) + Math.exp(b - max));
}

const QUESTIONS = {
  company: ["What is the employer's full registered company name?", "雇主的完整登记公司全称是什么？"],
  pay: ["What is the exact hourly/monthly pay, in writing?", "确切的时薪/月薪是多少？能否书面确认？"],
  hours: ["What are the exact shifts and weekly hours?", "具体的班次和每周工时是怎样的？"],
  location: ["What is the exact workplace address? Can I visit before starting?", "工作地点的确切地址是哪里？入职前能到店看看吗？"],
  contact: ["Who is the named contact, and what is their phone or work email?", "具名联系人是谁？电话或工作邮箱是多少？"],
  requirements: ["What are the actual requirements (age, certificates, experience)?", "具体要求有哪些（年龄/证件/经验）？"],
  payDate: ["On what date is pay issued, and by what method?", "发薪日是哪天？通过什么方式发放？"],
};

export function analyze(input) {
  const text = (input ?? "").toString();
  if (!text.trim()) {
    return {
      verdict: "empty",
      fields: Object.fromEntries(FIELDS.map((f) => [f, { value: null, status: "missing" }])),
      claims: [],
      questions: [],
      scamSignal: null,
      summaryEn: "Paste a job post to verify it claim by claim.",
      summaryZh: "粘贴一则招聘帖，逐条核验它的说法。",
    };
  }
  const fields = extractFields(text);
  const claims = [];

  for (const flag of HARD_FLAGS) {
    const m = text.match(flag.re);
    if (m) claims.push({ claim: m[0], type: flag.type, verdict: "unverifiable", hard: true, reasonEn: flag.reasonEn, reasonZh: flag.reasonZh });
  }
  for (const f of FIELDS) {
    const { value } = fields[f];
    if (value) {
      const c = fieldClaim(f, value, fields);
      claims.push({ claim: value, type: f, hard: false, ...c });
    } else {
      claims.push({
        claim: `(missing: ${FIELD_LABELS[f].en})`,
        type: f,
        verdict: "partial",
        hard: false,
        missing: true,
        reasonEn: `No ${FIELD_LABELS[f].en.toLowerCase()} stated — an unverifiable gap, ask before trusting.`,
        reasonZh: `未写${FIELD_LABELS[f].zh}——这是无法核验的空白，先问清再信任。`,
      });
    }
  }

  const hardCount = claims.filter((c) => c.hard).length;
  const softCount = claims.filter((c) => !c.hard && c.verdict !== "verifiable").length;
  const verdict = hardCount > 0 ? "no-go" : softCount >= 2 ? "caution" : "go";

  const questions = [];
  for (const f of FIELDS) {
    const claim = claims.find((c) => c.type === f);
    if (claim && claim.verdict !== "verifiable")
      questions.push({ field: f, en: QUESTIONS[f][0], zh: QUESTIONS[f][1] });
  }
  if (hardCount > 0)
    questions.unshift({
      field: "hard-flag",
      en: "Why is money / a code / off-platform chat required before any work? (A real employer will not require this — walk away.)",
      zh: "为什么还没开始工作就要先交钱/给验证码/去站外私聊？（正规雇主不会这样要求——直接放弃。）",
    });

  const summary = {
    "no-go": ["NO-GO — hard red flag present. Do not pay, do not send codes, do not move off-platform.", "不要去——出现硬红旗。不要交钱、不要给验证码、不要转站外私聊。"],
    caution: ["CAUTION — no hard red flag, but key claims are missing or vague. Ask the questions below first.", "谨慎——没有硬红旗，但关键信息缺失或含糊。先问清下面的问题。"],
    go: ["GO — claims are concrete and checkable. Still confirm pay and schedule in writing before starting.", "可以去——说法具体可核。入职前仍要把薪资和排班书面确认。"],
  }[verdict];

  return { verdict, fields, claims, questions, scamSignal: scamSignal(text), summaryEn: summary[0], summaryZh: summary[1] };
}

export function toMarkdown(result, original = "") {
  const lines = [
    "# JobPost Verifier report",
    "",
    `**Verdict: ${result.verdict.toUpperCase()}** — ${result.summaryEn}`,
    result.scamSignal == null ? "" : `On-device ML scam signal (Naive Bayes, supporting only): ${(result.scamSignal * 100).toFixed(0)}%`,
    "",
    "## Fields",
    "| Field | Value | Status |",
    "|---|---|---|",
    ...FIELDS.map((f) => `| ${FIELD_LABELS[f].en} | ${result.fields[f].value ?? "—"} | ${result.fields[f].status} |`),
    "",
    "## Claim-by-claim verification",
    "| Claim | Type | Verifiability | Reason |",
    "|---|---|---|---|",
    ...result.claims.map((c) => `| ${c.claim.replace(/\|/g, "\\|")} | ${c.type} | ${c.verdict}${c.hard ? " (hard red flag)" : ""} | ${c.reasonEn} |`),
    "",
    "## Questions to ask the employer",
    ...result.questions.map((q, i) => `${i + 1}. ${q.en} / ${q.zh}`),
  ];
  if (original.trim()) lines.push("", "## Original post", "", "```", original.trim(), "```");
  return lines.filter((l) => l !== "").join("\n") + "\n";
}
