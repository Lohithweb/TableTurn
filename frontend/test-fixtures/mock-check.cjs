// Browser-independent checks for the synthetic adapter, NOT Task 3 API acceptance tests.
const { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const temp = mkdtempSync(path.join(root, '.mock-test-'));
async function run() {
  writeFileSync(path.join(temp, 'package.json'), JSON.stringify({ type: 'commonjs' }));
  for (const source of ['types/order', 'mocks/menuData', 'services/api']) {
    const file = path.join(temp, source + '.js');
    mkdirSync(path.dirname(file), { recursive: true });
    const output = ts.transpileModule(readFileSync(path.join(root, 'src', source + '.ts'), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    writeFileSync(file, output);
  }
  const { orderService } = require(path.join(temp, 'services/api.js'));
  for (const source of ['COUNTER','CAPTAIN','TABLE_QR','ORDER_DESK']) {
    const result = await orderService.createOrder({ source, kitchenId: 'HSR',
      items: [{ dishId: 'demo-1', quantity: 2 }, { dishId: 'demo-2', quantity: 1 }] });
    assert.equal(result.source, source);
    assert.equal(result.totalPaise, 62000);
    assert.equal(result.status, 'DEMO_CREATED');
    console.log('PASS mock ' + source + ' — ₹620.00');
  }
  await assert.rejects(orderService.createOrder({ source: 'COUNTER', kitchenId: 'HSR',
    items: [{ dishId: 'demo-6', quantity: 1 }] }), /unavailable/);
  await assert.rejects(orderService.createOrder({ source: 'COUNTER', kitchenId: 'HSR',
    items: [{ dishId: 'demo-1', quantity: 0 }] }), /Quantity/);
  await assert.rejects(orderService.createOrder({ source: 'COUNTER', kitchenId: 'HSR', items: [] }), /Add at least one/);
  const hsr = await orderService.getMenu('HSR'), wf = await orderService.getMenu('WHITEFIELD');
  assert.equal(hsr.find(d => d.id === 'demo-6').available, false);
  assert.equal(wf.find(d => d.id === 'demo-6').available, true);
  console.log('PASS synthetic validation and independent kitchen availability');
  console.log('Mock checks only — no actual storage, server pricing, or status transition verified.');
}
run().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => rmSync(temp, {recursive: true, force: true}));
