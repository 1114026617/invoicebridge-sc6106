// Local-only integration check: wallet login -> invoice -> finance -> settlement.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ethers } = require('ethers');
const root = path.join(__dirname, '..');
const mnemonic = require(path.join(root, 'scripts/local-mnemonic'));
const deployment = require(path.join(root, 'deployments/localhost.json'));
const abi = (name) => JSON.parse(fs.readFileSync(path.join(root, 'shared/abis', name + '.json'), 'utf8'));
const provider = new ethers.JsonRpcProvider('http://127.0.0.1:8546');
const wallet = (i) => ethers.HDNodeWallet.fromPhrase(mnemonic, null, `m/44'/60'/0'/0/${i}`).connect(provider);
const supplier = wallet(12);
const reviewer = wallet(1);
const supplierTx = new ethers.NonceManager(supplier);
const reviewerTx = new ethers.NonceManager(reviewer);
const api = 'http://127.0.0.1:4000/api';

async function request(route, body, token) {
  const response = await fetch(api + route, {
    method: body ? 'POST' : 'GET',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(route + ': ' + response.status + ' ' + JSON.stringify(result));
  return result;
}
async function login(signer) {
  const { message } = await request('/auth/nonce', { address: signer.address });
  return (await request('/auth/verify', { address: signer.address,
    signature: await signer.signMessage(message) })).token;
}
async function main() {
  const usdc = new ethers.Contract(deployment.contracts.MockStablecoin, abi('MockStablecoin'), supplierTx);
  const manager = new ethers.Contract(deployment.contracts.LoanManager, abi('LoanManager'), supplierTx);
  const officerManager = manager.connect(reviewerTx);
  const supplierToken = await login(supplier);
  const reviewerToken = await login(reviewer);
  const dueDate = new Date(Date.now() + 150 * 86400_000).toISOString().slice(0, 10);
  const invoiceNumber = 'INV-SMOKE-' + Date.now();
  const { invoiceHash } = await request('/invoices', { invoiceNumber, buyerName: 'Demo Buyer Ltd',
    faceAmount: '120', dueDate, termDays: 30 }, supplierToken);
  if ((await usdc.balanceOf(supplier.address)) < ethers.parseUnits('100', 6)) await (await usdc.faucet()).wait();
  await (await manager.applyLoan(ethers.parseUnits('50', 6), 30, invoiceHash)).wait();
  const id = await manager.openLoanOf(supplier.address);
  assert.ok(id > 0n);
  await (await officerManager.approveLoan(id, ethers.parseUnits('50', 6))).wait();
  await (await usdc.approve(deployment.contracts.LoanManager, ethers.parseUnits('100', 6))).wait();
  await (await manager.depositCollateral(id)).wait();
  await (await manager.disburse(id)).wait();
  const [principal, interest] = await manager.amountOwed(id);
  await (await manager.repay(id, principal + interest)).wait();
  assert.equal(await manager.invoiceClaimed(invoiceHash), true);
  let duplicateBlocked = false;
  try { await manager.applyLoan.staticCall(ethers.parseUnits('10', 6), 30, invoiceHash); }
  catch { duplicateBlocked = true; }
  assert.equal(duplicateBlocked, true);
  let indexed = false;
  for (let i = 0; i < 20; i++) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    try {
      const loan = await request('/loans/' + id, null, supplierToken);
      if (loan.status === 'Repaid' || loan.loan?.status === 'Repaid') { indexed = true; break; }
    } catch (error) {
      if (!error.message.includes('404')) throw error;
    }
  }
  const queue = await request('/officer/queue', null, reviewerToken);
  const seeded = queue.items.find((x) => x.invoice?.invoiceNumber === 'INV-DEMO-005');
  assert.ok(seeded, 'seeded pending invoice should appear for reviewer');
  assert.equal(indexed, true, 'settlement should be indexed');
  process.stdout.write(JSON.stringify({ loanId: Number(id), invoiceHash,
    settled: indexed, duplicateBlocked, seededInvoiceVisible: true }) + '\n');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
