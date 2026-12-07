import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const root=process.cwd();
const css=fs.readFileSync(path.join(root,'src/mindtrack-walkin-pale-contrast-v11.css'),'utf8');
const walkin=fs.readFileSync(path.join(root,'src/pages/counselor/IndividualInventory.jsx'),'utf8');
const main=fs.readFileSync(path.join(root,'src/main.jsx'),'utf8');
test('Walk-in close is a real handler, styled with a large touch target',()=>{
  assert.match(walkin,/className="inventory-modal-head"/);
  assert.match(walkin,/onClick=\{closeDetails\}/);
  assert.match(css,/min-height:\s*48px/);
  assert.match(css,/position:\s*sticky/);
  assert.match(css,/touch-action:\s*manipulation/);
});
test('Stylesheet is included once at app entry',()=>{
  assert.equal(main.split('mindtrack-walkin-pale-contrast-v11.css').length-1,1);
});
test('Pale cards have dark solid text, headings use dark gradient',()=>{
  assert.match(css,/\.mt-transfer-card/);
  assert.match(css,/\.priority\.mild/);
  assert.match(css,/linear-gradient\(105deg, #0e345b/);
  assert.match(css,/-webkit-text-fill-color:\s*#163a62/);
});
test('Controls and semantic colors are not globally overwritten',()=>{
  assert.doesNotMatch(css,/body\.dark-mode (?:button|\*)/);
  assert.match(css,/\.mt-transfer-status/);
  assert.match(css,/\.inventory-modal-head/);
});
