import { EXPENSE_CATEGORIES, PRODUCT_CATEGORIES, type Product } from '../types';

export type ImportMode = 'expenses' | 'sales' | 'products';

export interface ParsedExpenseRow {
  id: string;
  selected: boolean;
  date: string;
  title: string;
  category: string;
  amount: number;
  paymentMethod: string;
  vendor: string;
}

export interface ParsedSaleRow {
  id: string;
  selected: boolean;
  date: string;
  itemName: string;
  matchedProductId: string;
  quantity: number;
  amount: number;
  paymentMethod: string;
  customerName: string;
}

export interface ParsedProductRow {
  id: string;
  selected: boolean;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  barcode: string;
}

function normalizeDateToken(raw: string, fallbackDate: string): string {
  const iso = /\b(20\d{2})[-/](\d{1,2})[-/](\d{1,2})\b/.exec(raw);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, '0')}-${iso[3].padStart(2, '0')}`;
  }
  const dmy = /\b(\d{1,2})[-/](\d{1,2})[-/](20\d{2}|\d{2})\b/.exec(raw);
  if (dmy) {
    const yr = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const day = Number(dmy[1]);
    const mon = Number(dmy[2]);
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      return `${yr}-${String(mon).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  return fallbackDate;
}

function detectPaymentMethod(line: string, allowed: string[]): string {
  const low = line.toLowerCase();
  if (/mtn|momo/.test(low)) return allowed.find((m) => /mtn|momo/i.test(m)) || 'MTN MoMo';
  if (/airtel/.test(low)) return allowed.find((m) => /airtel/i.test(m)) || 'Airtel Money';
  if (/card|visa|pos/.test(low)) return allowed.find((m) => /card/i.test(m)) || 'Card';
  if (/cash/.test(low)) return allowed.find((m) => /cash/i.test(m)) || 'Cash';
  return allowed[0] || 'Cash';
}

function inferExpenseCategory(title: string): string {
  const low = title.toLowerCase();
  if (/rent|landlord|shop/.test(low)) return 'Rent';
  if (/umeme|power|electr|water|nwsc|internet|data|airtime|gas/.test(low)) return 'Utilities';
  if (/restock|jms|abacus|surgipharm|wholesale|stock|supply|purchase/.test(low)) return 'Restocking';
  if (/salary|wage|staff|allowance|lunch/.test(low)) return 'Staff Wages';
  if (/boda|transport|fuel|delivery|taxi/.test(low)) return 'Transport';
  if (/bag|envelope|paper|receipt|label|clean/.test(low)) return 'Supplies';
  if (/license|nda|kcca|tax|permit/.test(low)) return 'Licenses & Permits';
  if (/repair|paint|plumb|maint/.test(low)) return 'Maintenance';
  return EXPENSE_CATEGORIES.includes('Other') ? 'Other' : EXPENSE_CATEGORIES[0];
}

function inferProductCategory(name: string): string {
  const low = name.toLowerCase();
  if (/syrup|benylin|ascoril|cough|zedex/.test(low)) return 'Cough Syrups';
  if (/cream|tube|clotrimazole|ketoconazole|fung|candid|funbact|hydrocortisone/.test(low)) return 'Antifungal & Creams';
  if (/panadol|paracetamol|ibuprofen|diclofenac|hedex|action|pain/.test(low)) return 'Painkillers';
  if (/amox|ampiclox|omeprazole|doxy|azithro|caps|antibiotic/.test(low)) return 'Capsules & Antibiotics';
  if (/coartem|malaria|artesun/.test(low)) return 'Antimalarials';
  if (/perfume|parfum|oud|roll-on|deodorant|spray/.test(low)) return 'Perfumes & Fragrances';
  if (/lotion|vaseline|jelly|cocoa/.test(low)) return 'Skincare & Lotions';
  if (/pad|always|dettol|soap|toothpaste/.test(low)) return 'Personal Care & Toiletries';
  return PRODUCT_CATEGORIES[0];
}

function fixOcrNumericTokens(line: string): string {
  return line
    .split(/(\s+)/)
    .map((part) => {
      if (!part || /^\s+$/.test(part)) return part;
      // Only repair tokens that already contain at least one digit and consist solely of digit/OCR-lookalike chars
      if (!/\d/.test(part)) return part;
      if (!/^[0-9OoIl|.,kK-]+$/.test(part)) return part;
      const suffixMatch = /(k)$/i.exec(part);
      const body = suffixMatch ? part.slice(0, -1) : part;
      const fixed = body.replace(/[Oo]/g, '0').replace(/[Il|]/g, '1');
      return suffixMatch ? `${fixed}k` : fixed;
    })
    .join('');
}

function cleanItemText(raw: string): string {
  return raw
    .replace(/^[\s\-–—_~|*•·.=+:,;\\/`'"()[\]]+/, '')
    .replace(/[\s\-–—_~|*•·.=+:,;\\/`'"()[\]]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isReadableFreeformLine(rawLine: string, cleanedItemText: string): boolean {
  const noSpace = rawLine.replace(/\s+/g, '');
  if (noSpace.length < 4) return false;
  const alphaNumCount = (noSpace.match(/[a-zA-Z0-9.,-]/g) || []).length;
  if (alphaNumCount / noSpace.length < 0.65) return false;
  if (!/[a-zA-Z]{2,}/.test(cleanedItemText)) return false;
  const letters = (cleanedItemText.match(/[a-zA-Z]/g) || []).length;
  return letters >= 2 && cleanedItemText.length >= 2;
}

function parseNumericToken(token: string): number {
  const cleaned = token.replace(/,/g, '').trim().toLowerCase();
  if (cleaned.endsWith('k')) {
    const val = Number(cleaned.slice(0, -1));
    return Number.isFinite(val) ? val * 1000 : 0;
  }
  const val = Number(cleaned);
  return Number.isFinite(val) ? val : 0;
}

function stripNoise(line: string): string {
  return fixOcrNumericTokens(line)
    .replace(/\b(ugx|shs?|kes|usd)\b/gi, '')
    .replace(/\b(mtn\s*momo|momo|airtel\s*money|airtel|cash|card)\b/gi, '')
    .replace(/\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/](?:20)?\d{2})\b/g, '')
    .replace(/[|•·~_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripDosageUnitsForNumbers(line: string): string {
  return line.replace(/\b\d+(?:\.\d+)?\s*(?:mg|ml|mcg|g|kg|iu|%)\b/gi, ' ');
}

export function parseCsvMatrix(text: string): string[][] {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((line) => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if ((ch === ',' || ch === '\t' || ch === ';') && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

export function parseExpenseLines(text: string, paymentMethods: string[], defaultDate: string): ParsedExpenseRow[] {
  const rows: ParsedExpenseRow[] = [];
  const rawLines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  for (const line of rawLines) {
    if (/^(date|title|description|expense)[,;\t|]/i.test(line)) continue;

    // CSV/delimiter structured row
    if (line.includes(',') || line.includes('\t') || line.includes('|') || line.includes(';')) {
      const cells = parseCsvMatrix(line)[0] || [];
      if (cells.length >= 2) {
        const numericCells = cells
          .map((c, idx) => ({ idx, val: parseNumericToken(c.replace(/[^0-9.,kK]/g, '')) }))
          .filter((x) => x.val > 0 && !/^\d{1,2}[-/]\d{1,2}/.test(cells[x.idx]));
        const amount = numericCells[numericCells.length - 1]?.val || 0;
        const date = normalizeDateToken(cells[0], defaultDate);
        const textCells = cells.filter((c, idx) => idx !== numericCells[numericCells.length - 1]?.idx && normalizeDateToken(c, '') === '');
        const title = (textCells[0] || 'Shop Expense').trim();
        const category = textCells[1] && EXPENSE_CATEGORIES.includes(textCells[1]) ? textCells[1] : inferExpenseCategory(title);
        if (title && amount > 0) {
          rows.push({
            id: crypto.randomUUID(),
            selected: true,
            date,
            title,
            category,
            amount,
            paymentMethod: detectPaymentMethod(line, paymentMethods),
            vendor: textCells[2] || '',
          });
          continue;
        }
      }
    }

    // Freeform handwritten / OCR line e.g. "12/12/2026 Rent shop 180,000 MoMo"
    if (/^(?:page\s*\d+|sub[\s-]?total|grand[\s-]?total|balance\s+due|tel:|tin:|p\.o\.\s*box)/i.test(line)) {
      continue;
    }
    const date = normalizeDateToken(line, defaultDate);
    const paymentMethod = detectPaymentMethod(line, paymentMethods);
    const cleaned = stripNoise(line);
    const forNumbers = stripDosageUnitsForNumbers(cleaned);
    const nums = Array.from(forNumbers.matchAll(/\b\d[\d,]*k?\b/gi));
    if (nums.length === 0) continue;

    const lastNum = nums[nums.length - 1];
    const amount = parseNumericToken(lastNum[0]);
    if (amount < 50 || amount > 500_000_000) continue;

    const title = cleanItemText(cleaned.replace(lastNum[0], ''));
    if (!title || !isReadableFreeformLine(line, title)) continue;

    rows.push({
      id: crypto.randomUUID(),
      selected: true,
      date,
      title,
      category: inferExpenseCategory(title),
      amount,
      paymentMethod,
      vendor: '',
    });
  }

  return rows;
}

export function parseSaleLines(
  text: string,
  products: Product[],
  paymentMethods: string[],
  defaultDate: string
): ParsedSaleRow[] {
  const rows: ParsedSaleRow[] = [];
  const rawLines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const matchProduct = (name: string): Product | undefined => {
    const q = name.toLowerCase();
    return products.find(
      (p) =>
        !p.deletedAt &&
        (p.name.toLowerCase() === q ||
          p.name.toLowerCase().includes(q) ||
          q.includes(p.name.toLowerCase().split(' ')[0]))
    );
  };

  for (const line of rawLines) {
    if (/^(date|item|product|description|receipt)[,;\t|]/i.test(line)) continue;

    const date = normalizeDateToken(line, defaultDate);
    const paymentMethod = detectPaymentMethod(line, paymentMethods);

    if (line.includes(',') || line.includes('\t') || line.includes('|') || line.includes(';')) {
      const cells = parseCsvMatrix(line)[0] || [];
      if (cells.length >= 2) {
        const textCells = cells.filter((c) => normalizeDateToken(c, '') === '' && !/^\d[\d,.]*k?$/i.test(c.trim()));
        const numCells = cells
          .filter((c) => /^\d[\d,.]*k?$/i.test(c.trim()))
          .map((c) => parseNumericToken(c));
        const itemName = (textCells[0] || 'Counter Sale').trim();
        const qty = numCells.length >= 2 ? Math.max(0.1, numCells[0]) : 1;
        const amount = numCells.length >= 2 ? numCells[numCells.length - 1] : numCells[0] || 0;
        if (amount > 0) {
          const matched = matchProduct(itemName);
          rows.push({
            id: crypto.randomUUID(),
            selected: true,
            date,
            itemName: matched?.name || itemName,
            matchedProductId: matched?.id || '',
            quantity: qty,
            amount,
            paymentMethod,
            customerName: textCells[1] || 'Walk-in Customer',
          });
          continue;
        }
      }
    }

    if (/^(?:page\s*\d+|sub[\s-]?total|grand[\s-]?total|balance\s+due|tel:|tin:|p\.o\.\s*box)/i.test(line)) {
      continue;
    }

    const cleaned = stripNoise(line);
    // Look for explicit qty like "x2" or "2 pcs"
    let qty = 1;
    let working = cleaned;
    const qtyMatch = /\b(?:x\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:pcs|strips?|packs?|bottles?|tubes?|tabs?))\b/i.exec(working);
    if (qtyMatch) {
      qty = Math.max(0.1, Number(qtyMatch[1] || qtyMatch[2]) || 1);
      working = working.replace(qtyMatch[0], ' ').trim();
    }

    const forNumbers = stripDosageUnitsForNumbers(working);
    const nums = Array.from(forNumbers.matchAll(/\b\d[\d,]*k?\b/gi));
    if (nums.length === 0) continue;

    const lastNum = nums[nums.length - 1];
    const amount = parseNumericToken(lastNum[0]);
    if (amount < 50 || amount > 500_000_000) continue;

    const itemName = cleanItemText(working.replace(lastNum[0], ''));
    if (!itemName || !isReadableFreeformLine(line, itemName)) continue;

    const matched = matchProduct(itemName);

    rows.push({
      id: crypto.randomUUID(),
      selected: true,
      date,
      itemName: matched?.name || itemName,
      matchedProductId: matched?.id || '',
      quantity: qty,
      amount,
      paymentMethod,
      customerName: 'Walk-in Customer',
    });
  }

  return rows;
}

export function parseProductLines(text: string): ParsedProductRow[] {
  const rows: ParsedProductRow[] = [];
  const rawLines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  for (const line of rawLines) {
    if (/^(name|item|product|medicine)[,;\t|]/i.test(line)) continue;

    if (line.includes(',') || line.includes('\t') || line.includes('|') || line.includes(';')) {
      const cells = parseCsvMatrix(line)[0] || [];
      if (cells.length >= 2) {
        const name = cells[0]?.trim();
        if (!name) continue;
        const numVals = cells.slice(1).map((c) => parseNumericToken(c.replace(/[^0-9.,kK]/g, ''))).filter((n) => n > 0);
        const qty = numVals[0] || 1;
        const costPrice = numVals.length >= 2 ? numVals[1] : 0;
        const sellingPrice = numVals.length >= 3 ? numVals[2] : Math.round((costPrice * 1.35) / 500) * 500;
        rows.push({
          id: crypto.randomUUID(),
          selected: true,
          name,
          category: inferProductCategory(name),
          unit: 'Pack',
          quantity: qty,
          costPrice,
          sellingPrice: sellingPrice || costPrice,
          barcode: '',
        });
        continue;
      }
    }

    if (/^(?:page\s*\d+|sub[\s-]?total|grand[\s-]?total|balance\s+due|tel:|tin:|p\.o\.\s*box|invoice\s*#?)/i.test(line)) {
      continue;
    }

    const cleaned = stripNoise(line);
    const forNumbers = stripDosageUnitsForNumbers(cleaned);
    const nums = Array.from(forNumbers.matchAll(/\b\d[\d,]*k?\b/gi));
    if (nums.length === 0) continue;

    let name = cleaned;
    for (const m of nums) {
      name = name.replace(m[0], ' ');
    }
    name = cleanItemText(name);
    if (!name || !isReadableFreeformLine(line, name)) continue;

    const vals = nums.map((m) => parseNumericToken(m[0])).filter((v) => v > 0 && v <= 500_000_000);
    if (vals.length === 0) continue;

    const quantity = vals.length >= 2 ? vals[0] : 1;
    const costPrice = vals.length >= 3 ? vals[1] : vals.length === 2 ? vals[1] : vals[0];
    if (costPrice < 50) continue;
    const sellingPrice = vals.length >= 3 ? vals[2] : Math.round((costPrice * 1.35) / 500) * 500;

    rows.push({
      id: crypto.randomUUID(),
      selected: true,
      name,
      category: inferProductCategory(name),
      unit: 'Pack',
      quantity,
      costPrice,
      sellingPrice: sellingPrice || costPrice,
      barcode: '',
    });
  }

  return rows;
}
