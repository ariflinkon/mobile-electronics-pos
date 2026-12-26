import { plain } from './words'

/** Speech comes in Bangla letters, but models are written in English. The words shops use are turned back. */
const WORDS: Record<string, string> = { স্যামসাং: 'samsung', স্যামসাঙ: 'samsung', শাওমি: 'xiaomi', রেডমি: 'redmi', পোকো: 'poco', রিয়েলমি: 'realme', ভিভো: 'vivo', অপো: 'oppo', ওয়ানপ্লাস: 'oneplus', ওয়ালটন: 'walton', সিম্ফনি: 'symphony', সিম্ফোনি: 'symphony', আইটেল: 'itel', টেকনো: 'tecno', ইনফিনিক্স: 'infinix', নোকিয়া: 'nokia', নকিয়া: 'nokia', অনার: 'honor', হুয়াওয়ে: 'huawei', মটোরোলা: 'motorola', গুগল: 'google', পিক্সেল: 'pixel', আইফোন: 'iphone', অ্যাপল: 'apple', এপল: 'apple', গ্যালাক্সি: 'galaxy', নোট: 'note', প্রো: 'pro', ম্যাক্স: 'max', প্লাস: 'plus', আলট্রা: 'ultra', আল্ট্রা: 'ultra', মিনি: 'mini', লাইট: 'lite', স্পার্ক: 'spark', হট: 'hot', স্মার্ট: 'smart', পপ: 'pop', ক্যামন: 'camon', সনি: 'sony', সিঙ্গার: 'singer', ভিশন: 'vision', এলজি: 'lg', গ্রি: 'gree', হায়ার: 'haier', মিনিস্টার: 'minister', যমুনা: 'jamuna', এইচপি: 'hp', ডেল: 'dell', লেনোভো: 'lenovo', আসুস: 'asus', এসার: 'acer', বাসেউস: 'baseus', অ্যাংকার: 'anker', কালো: 'black', সাদা: 'white', নীল: 'blue', সবুজ: 'green', সোনালি: 'gold', রুপালি: 'silver', লাল: 'red', জিবি: 'gb', এ: 'a', এস: 's', এক্স: 'x', ওয়াই: 'y', সি: 'c', এম: 'm', এফ: 'f', জি: 'g', ফাইভজি: '5g', ফোরজি: '4g' }
const table = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k.normalize('NFC'), v]))
/** "স্যামসাং এ ১৫" becomes "samsung a15". */
export const latin = (text: string) => plain(text.normalize('NFC')).split(/\s+/).map((w) => table[w] ?? w).join(' ').replace(/\b([a-z]) (?=\d)/g, '$1')
/** "রেডমি ১৩সি কভার ২০টি ১২০ টাকা" as name, number and price. The person looks at it before anything is saved. */
export function heard(text: string): { name: string; qty: number | null; price: number | null } {
  let rest = ` ${plain(text.normalize('NFC')).replace(/[,।]/g, '')} `, qty: number | null = null, price: number | null = null
  rest = rest.replace(/\s(?:দাম|দর|মূল্য|কেনা)\s+(\d+)(?:\s*টাকা)?(?=\s)|\s(\d+)\s*টাকা(?:\s*(?:করে|দরে))?(?=\s)/, (_, a, b) => { price = Number(a ?? b) * 100; return ' ' })
  rest = rest.replace(/\s(\d+)\s*(?:টি|টা|পিস|খানা|পিচ)(?=\s)/, (_, a) => { qty = Number(a); return ' ' })
  return { name: latin(rest.trim()), qty, price }
}
