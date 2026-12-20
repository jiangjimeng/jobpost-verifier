import assert from "node:assert/strict";
import { analyze, toMarkdown } from "./engine.js";

let passed = 0;
const check = (name, fn) => { fn(); passed++; console.log(`ok ${passed} - ${name}`); };

// 1. Chinese scam: deposit + WeChat + daily 800 -> no-go with hard flags
check("zh scam -> no-go", () => {
  const r = analyze("兼职刷单日结800，先交押金后返利，加微信私聊，名额有限。");
  assert.equal(r.verdict, "no-go");
  assert.ok(r.claims.some((c) => c.hard && c.type === "upfront-fee"));
  assert.ok(r.claims.some((c) => c.hard && c.type === "brushing-task"));
});

// 2. Chinese legit: full company + address + hourly + pay date -> go
check("zh legit -> go", () => {
  const r = analyze("青禾餐饮有限公司招聘兼职服务员，门店地址解放街12号，时薪18元，每月10号发薪，每周3天可排班，联系电话13812345678，要求年满18岁有健康证，可到店面谈，无需任何费用。");
  assert.equal(r.verdict, "go", JSON.stringify(r.claims, null, 2));
  assert.ok(r.fields.company.value.includes("有限公司"));
  assert.ok(r.fields.payDate.value);
});

// 3. Incomplete: only vague pay, no company/location -> caution
check("incomplete -> caution", () => {
  const r = analyze("招兼职，工资面议，时间灵活，有意私信。");
  assert.equal(r.verdict, "caution");
  assert.equal(r.fields.company.status, "missing");
  assert.ok(r.questions.length >= 3);
});

// 4. English scam: registration fee + WhatsApp -> no-go
check("en scam -> no-go", () => {
  const r = analyze("Easy data entry job, earn $400 per day from your phone. Pay a small registration fee to start, contact us on WhatsApp only.");
  assert.equal(r.verdict, "no-go");
  assert.ok(r.claims.some((c) => c.hard));
});

// 5. English legit: LLC + address + $18/hr + paid every Friday -> go
check("en legit -> go", () => {
  const r = analyze("Bluebird Cafe LLC is hiring a part-time barista at 214 Main Street. Pay is $18/hr, paid every Friday. Schedule: 20 hours per week, weekends. Requirements: food handler card. Apply in person or email jobs@bluebirdcafe.example.");
  assert.equal(r.verdict, "go", JSON.stringify(r.claims, null, 2));
});

// 6. Empty input -> empty verdict, no crash
check("empty -> empty", () => {
  const r = analyze("   ");
  assert.equal(r.verdict, "empty");
  assert.deepEqual(r.claims, []);
  assert.equal(analyze(null).verdict, "empty");
});

// 7. Mixed EN/ZH -> table produced, fields kept
check("mixed zh/en -> claims table", () => {
  const r = analyze("星野咖啡有限公司 hiring part-time，地址中山路88号，时薪20元，paid every Friday，每周4天，email hr@xingye.example，要求有健康证。");
  assert.ok(["go", "caution"].includes(r.verdict));
  assert.ok(r.fields.company.value);
  assert.ok(r.fields.location.value);
  assert.ok(r.claims.length >= 7);
});

// 8. Verification-code request vetoes an otherwise complete post -> no-go
check("code request -> no-go despite complete fields", () => {
  const r = analyze("青禾餐饮有限公司招聘，地址解放街12号，时薪18元，每月10号发薪，每周3天，电话13812345678，要求年满18岁。入职前请把短信验证码发给我们核实身份。");
  assert.equal(r.verdict, "no-go");
  assert.ok(r.claims.some((c) => c.hard && c.type === "credential-request"));
});

// 9. ML signal separates scam from legit; markdown report is complete
check("ml signal + markdown", () => {
  const scam = analyze("兼职刷单日结800，先交押金后返利，加微信私聊。");
  const legit = analyze("青禾餐饮有限公司，地址解放街12号，时薪18元，每月10号发薪，到店面谈。");
  assert.ok(scam.scamSignal > legit.scamSignal, `${scam.scamSignal} vs ${legit.scamSignal}`);
  const md = toMarkdown(scam, "兼职刷单日结800");
  assert.ok(md.includes("NO-GO") && md.includes("Claim-by-claim") && md.includes("Questions to ask"));
});

console.log(`\nAll ${passed} tests passed.`);
