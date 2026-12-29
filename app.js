import {
  createPublicClient,
  createWalletClient,
  http,
  fallback,
  encodeFunctionData,
  formatUnits,
} from 'viem';
import { privateKeyToAccount, mnemonicToAccount } from 'viem/accounts';
import { base } from 'viem/chains';
import artifact from './VeniceRescue.json';

const OLD_ADDRESS = '0x047D2881B485519c793e0Decd4dBD08c2E142b7E';
const NEW_ADDRESS = '0x21B26889a98b44F60bC0819FbaDc4e89B48D5CEb';
const STAKING = '0x321b7ff75154472B18EDb199033fF4D116F340Ff';
const VVV = '0xacfE6019Ed1A7Dc6f7B508C02d1b04ec88cC21bf';

const pub = createPublicClient({
  chain: base,
  transport: fallback([
    http('https://mainnet.base.org'),
    http('https://base-rpc.publicnode.com'),
    http('https://base.llamarpc.com'),
  ]),
});

const erc20Abi = [
  { name: 'balanceOf', type: 'function', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }], outputs: [{ name: '', type: 'uint256' }] },
];
const stakingAbi = [
  { name: 'pendingRewards', type: 'function', stateMutability: 'view', inputs: [{ name: 'u', type: 'address' }], outputs: [{ name: '', type: 'uint256' }] },
];
const $ = (id) => document.getElementById(id);
let prepared = null;

function shortError(e) {
  const msg = e?.shortMessage || e?.message || String(e);
  if (msg.includes('insufficient funds')) return 'ETH کیف جدید برای گس کافی نیست.';
  if (msg.includes('nonce')) return 'nonce کیف قدیمی عوض شد. دوباره تلاش کن.';
  if (msg.includes('only receiver')) return 'قرارداد فقط از کیف جدید قبول می‌کند.';
  return msg;
}

function log(text, cls = '') {
  const el = $('log');
  const div = document.createElement('div');
  div.className = 'line ' + cls;
  div.textContent = text;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
}

async function accountFromSecret(secret, expected, label) {
  const s = secret.trim();
  if (!s) throw new Error(label + ' را وارد کن.');
  if (/^0x[0-9a-fA-F]{64}$/.test(s)) {
    const acc = privateKeyToAccount(s);
    if (acc.address.toLowerCase() !== expected.toLowerCase()) {
      throw new Error('آدرس ' + label + ' با کلید نمی‌خواند: ' + acc.address);
    }
    return acc;
  }
  const words = s.split(/\s+/);
  if (words.length >= 12) {
    const paths = [];
    for (let i = 0; i < 6; i++) paths.push(`m/44'/60'/0'/0/${i}`);
    paths.push("m/44'/60'/0'/0", "m/44'/60'/0'");
    for (const path of paths) {
      try {
        const acc = mnemonicToAccount(words.join(' '), { path });
        if (acc.address.toLowerCase() === expected.toLowerCase()) return acc;
      } catch {}
    }
    throw new Error('آدرس از این عبارت پیدا نشد. private key کیف ' + label + ' را وارد کن.');
  }
  throw new Error(label + ' باید private key یا seed phrase باشد.');
}

async function refreshStatus() {
  try {
    const [oldNonce, oldCode, pending, newEth, newNonce, newVvv] = await Promise.all([
      pub.getTransactionCount({ address: OLD_ADDRESS }),
      pub.getCode({ address: OLD_ADDRESS }),
      pub.readContract({ address: STAKING, abi: stakingAbi, functionName: 'pendingRewards', args: [OLD_ADDRESS] }),
      pub.getBalance({ address: NEW_ADDRESS }),
      pub.getTransactionCount({ address: NEW_ADDRESS }),
      pub.readContract({ address: VVV, abi: erc20Abi, functionName: 'balanceOf', args: [NEW_ADDRESS] }),
    ]);
    $('status').innerHTML =
      `<div><span>ریوارد آماده</span><b>${formatUnits(pending, 18)} VVV</b></div>` +
      `<div><span>گس کیف جدید</span><b>${formatUnits(newEth, 18)} ETH</b></div>` +
      `<div><span>nonce کیف قدیمی</span><b>${oldNonce}</b></div>` +
      `<div><span>VVV کیف جدید</span><b>${formatUnits(newVvv, 18)} VVV</b></div>` +
      `<div><span>کد کیف قدیمی</span><b class="mono">${oldCode.slice(0, 16)}…</b></div>`;
    return { oldNonce, oldCode, pending, newEth, newNonce };
  } catch (e) {
    $('status').innerHTML = `<div class="err">خطا در خواندن شبکه: ${shortError(e)}</div>`;
    throw e;
  }
}

async function prepare() {
  $('log').innerHTML = '';
  $('result').innerHTML = '';
  prepared = null;
  $('sendBtn').disabled = true;
  try {
    log('در حال بررسی کلیدها و شبکه...');
    const [oldAcc, newAcc] = await Promise.all([
      accountFromSecret($('oldKey').value, OLD_ADDRESS, 'قدیمی'),
      accountFromSecret($('newKey').value, NEW_ADDRESS, 'جدید'),
    ]);
    const st = await refreshStatus();
    if (st.pending === 0n) throw new Error('ریواردی برای claim نیست.');
    const fees = await pub.estimateFeesPerGas();
    const need = 900000n * fees.maxFeePerGas; // deploy 600k + type4 300k gas limit
    if (st.newEth < need) {
      throw new Error('گس کیف جدید کم است. حداقل حدود ' + formatUnits(need, 18) + ' ETH روی Base لازم است. الان: ' + formatUnits(st.newEth, 18));
    }
    prepared = { oldAcc, newAcc };
    $('sendBtn').disabled = false;
    log('آماده است. کیف جدید: ' + newAcc.address, 'ok');
    log('با زدن دکمه بعدی، قرارداد ساخته می‌شود و claim و انتقال در یک تراکنش انجام می‌شود.');
  } catch (e) {
    log(shortError(e), 'err');
  }
}

async function sendRescue() {
  if (!prepared) return;
  $('sendBtn').disabled = true;
  $('prepareBtn').disabled = true;
  const { oldAcc, newAcc } = prepared;
  const wallet = createWalletClient({ account: newAcc, chain: base, transport: pub.transport });
  try {
    log('۱. ساخت قرارداد نجات...');
    const deployHash = await wallet.deployContract({
      abi: artifact.abi,
      bytecode: artifact.bytecode,
      args: [newAcc.address],
      gas: 600000n,
    });
    log('تراکنش ساخت قرارداد: ' + deployHash);
    const deployReceipt = await pub.waitForTransactionReceipt({ hash: deployHash });
    if (deployReceipt.status !== 'success') throw new Error('ساخت قرارداد ناموفق بود.');
    const rescue = deployReceipt.contractAddress;
    log('قرارداد ساخته شد: ' + rescue, 'ok');

    const oldNonce = await pub.getTransactionCount({ address: OLD_ADDRESS });
    log('۲. خواندن nonce کیف قدیمی: ' + oldNonce);
    const authorization = await wallet.signAuthorization({
      account: oldAcc,
      contractAddress: rescue,
      nonce: oldNonce,
      chainId: 8453,
    });
    log('۳. ارسال تراکنش claim و انتقال...');
    const hash = await wallet.sendTransaction({
      authorizationList: [authorization],
      data: encodeFunctionData({ abi: artifact.abi, functionName: 'claim' }),
      to: OLD_ADDRESS,
      gas: 300000n,
    });
    log('تراکنش: ' + hash);
    const receipt = await pub.waitForTransactionReceipt({ hash });
    if (receipt.status !== 'success') throw new Error('تراکنش claim ناموفق بود.');
    const [vvvBal, pending] = await Promise.all([
      pub.readContract({ address: VVV, abi: erc20Abi, functionName: 'balanceOf', args: [NEW_ADDRESS] }),
      pub.readContract({ address: STAKING, abi: stakingAbi, functionName: 'pendingRewards', args: [OLD_ADDRESS] }),
    ]);
    log('تمام شد. VVV کیف جدید: ' + formatUnits(vvvBal, 18) + ' VVV', 'ok');
    log('ریوارد باقی‌مانده کیف قدیمی: ' + formatUnits(pending, 18) + ' VVV');
    $('result').innerHTML =
      `<div class="okbox"><b>انجام شد</b><br>کیف جدید حالا <b>${formatUnits(vvvBal, 18)} VVV</b> دارد.<br>` +
      `<a target="_blank" rel="noopener" href="https://basescan.org/tx/${hash}">تراکنش در Basescan</a></div>`;
    await refreshStatus();
  } catch (e) {
    log(shortError(e), 'err');
    try { await refreshStatus(); } catch {}
  } finally {
    $('prepareBtn').disabled = false;
  }
}

$('prepareBtn').addEventListener('click', prepare);
$('sendBtn').addEventListener('click', sendRescue);
refreshStatus().catch(() => {});
