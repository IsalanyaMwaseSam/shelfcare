import { UGANDA_STARTER_CATALOG } from '../db/starterCatalog';

export interface BarcodeLookupResult {
  found: boolean;
  source: 'starter' | 'online' | 'none';
  name?: string;
  genericName?: string;
  category?: string;
  unit?: string;
  costPrice?: number;
  sellingPrice?: number;
  supplier?: string;
}

function inferCategory(rawTags: string, name: string): string {
  const hay = `${rawTags} ${name}`.toLowerCase();
  if (/perfume|parfum|cologne|fragrance|deodorant|body spray|roll-on/.test(hay)) return 'Perfumes & Fragrances';
  if (/lotion|cream|vaseline|jelly|moistur|skincare|serum|sunscreen/.test(hay)) return 'Skincare & Lotions';
  if (/soap|shampoo|pad|sanitary|toothpaste|brush|hygiene|dettol|antiseptic/.test(hay)) return 'Personal Care & Toiletries';
  if (/diaper|baby|infant|maternal/.test(hay)) return 'Mother & Baby';
  if (/syrup|cough|expectorant/.test(hay)) return 'Cough Syrups';
  if (/fungal|clotrimazole|ketoconazole|ointment/.test(hay)) return 'Antifungal & Creams';
  if (/vitamin|supplement|zinc|omega|calcium/.test(hay)) return 'Vitamins & Supplements';
  if (/paracetamol|ibuprofen|pain|diclofenac|aspirin/.test(hay)) return 'Painkillers';
  return 'General Retail';
}

export async function lookupBarcodeDetails(barcode: string): Promise<BarcodeLookupResult> {
  const clean = barcode.trim();
  if (!clean) return { found: false, source: 'none' };

  // 1. Check built-in Ugandan starter catalog first (works 100% offline)
  const localMatch = UGANDA_STARTER_CATALOG.find(
    (item) => item.barcode.toLowerCase() === clean.toLowerCase() || item.sku.toLowerCase() === clean.toLowerCase()
  );
  if (localMatch) {
    return {
      found: true,
      source: 'starter',
      name: localMatch.name,
      genericName: localMatch.genericName,
      category: localMatch.category,
      unit: localMatch.unit,
      costPrice: localMatch.costPrice,
      sellingPrice: localMatch.sellingPrice,
      supplier: localMatch.supplier,
    };
  }

  // 2. If online, query free public Open Beauty Facts & Open Food Facts databases (perfumes, cosmetics, supplements, drinks, toiletries)
  if (!navigator.onLine) {
    return { found: false, source: 'none' };
  }

  const endpoints = [
    `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`,
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`,
  ];

  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3500);
      const res = await fetch(url, { signal: controller.signal });
      window.clearTimeout(timer);
      if (!res.ok) continue;

      const data = (await res.json()) as {
        status?: number;
        product?: {
          product_name?: string;
          brands?: string;
          quantity?: string;
          categories?: string;
        };
      };

      if (data.status === 1 && data.product?.product_name) {
        const pName = data.product.product_name.trim();
        const brand = (data.product.brands || '').split(',')[0].trim();
        const fullName = brand && !pName.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${pName}` : pName;
        return {
          found: true,
          source: 'online',
          name: fullName,
          genericName: brand || '',
          category: inferCategory(data.product.categories || '', fullName),
          unit: data.product.quantity?.trim() || 'Piece',
        };
      }
    } catch {
      // Ignore timeout / network error and try next source
    }
  }

  return { found: false, source: 'none' };
}
