const test = require("node:test");
const assert = require("node:assert/strict");
const { protectText, serializeRows } = require("../csv-export.js");

const formulaInputs = [
  "=1+1",
  "+SUM(A1:A2)",
  "-1+1",
  "@SUM(A1:A2)",
  "\t=1+1",
  "\r=1+1",
  "\n=1+1",
  "\u0001=1+1",
  " \t=1+1",
  "\uFEFF=1+1",
];

for (const input of formulaInputs) {
  test(`neutralizes formula-like CSV text ${JSON.stringify(input)}`, () => {
    assert.equal(protectText(input), "'" + input);
  });
}

test("preserves ordinary text and non-text values", () => {
  assert.equal(protectText("Variance Trading Corporation"), "Variance Trading Corporation");
  assert.equal(protectText("  ordinary text"), "  ordinary text");
  assert.equal(protectText(-42), -42);
});

test("serializes protected and ordinary values with CSV escaping", () => {
  assert.equal(
    serializeRows([['=SUM("a,b")', 'ordinary, "quoted"\ntext']]),
    `"'=SUM(""a,b"")","ordinary, ""quoted""\ntext"`
  );
});
