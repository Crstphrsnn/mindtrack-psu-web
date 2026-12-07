import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const read=name=>readFileSync(new URL(name,root),'utf8');

test('Walk-in Counseling is the visible counselor and admin navigation title while route remains unchanged',()=>{
  const menu=read('src/components/Layout.jsx');
  assert.match(menu,/\["\/individual-inventory", "Walk-in Counseling", FileText\]/);
  assert.match(menu,/\["\/individual-inventory", "Walk-in Counseling Cases", FileText\]/);
  assert.doesNotMatch(menu,/\["\/individual-inventory", "Individual Inventory/);
});
test('Walk-in Counseling page titles, new entry and dialog labels are consistent',()=>{
  const page=read('src/pages/counselor/IndividualInventory.jsx');
  for(const label of ['Walk-in Counseling Cases','Walk-in Counseling sections','New Walk-in Counseling Entry','Edit Walk-in Counseling Entry'])
    assert.ok(page.includes(label),label);
  assert.ok(!page.includes("'Individual Inventory'"));
  assert.match(page,/Confidential counselor notes remain hidden/);
  assert.match(page,/!isAdmin && <section className="mt-inventory-detail-section"><h3>Confidential counseling documentation/);
});
test('Reports and Analytics show Walk-in Counseling without changing the stored inventory key',()=>{
  const app=read('src/App.jsx');
  assert.match(app,/\["inventory", "Walk-in Counseling"\]/);
  assert.match(app,/Walk-in Counseling — Aggregate Report/);
  assert.match(app,/Walk-in Counseling Cases/);
  assert.match(app,/report\.inventoryTotal/);
});
test('dark-mode styles use light text for role workspaces and inputs while preserving badges and print colors',()=>{
  const theme=read('src/theme.css');
  assert.match(theme,/GLOBAL DARK-MODE ACCESSIBILITY/);
  assert.match(theme,/--mt-text: #edf4ff/);
  assert.match(theme,/\.app-shell \.content :is\(p, small, label, legend, dt, dd, li,/);
  assert.match(theme,/\.app-shell \.content :is\(th, td\)/);
  assert.match(theme,/\.app-shell \.content :is\(input:not\(\[type="checkbox"\]\)/);
  assert.match(theme,/\.status \*, \.badge \*/);
  assert.match(theme,/@media print/);
});
test('white text exceeds WCAG AAA normal-text contrast on dark surfaces',()=>{
  const luminance=hex=>{
    const values=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
    return values[0]*0.2126+values[1]*0.7152+values[2]*0.0722;
  };
  for(const background of ['#172235','#111d31','#22314a','#0b1220']) {
    const ratio=(luminance('#edf4ff')+0.05)/(luminance(background)+0.05);
    assert.ok(ratio>=7,`${background}: ratio ${ratio.toFixed(2)}`);
  }
});
