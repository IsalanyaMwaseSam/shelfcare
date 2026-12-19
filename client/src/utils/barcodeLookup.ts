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
  if (/perfume|parfum|cologne|fragrance|deodorant|body spray|roll-on|eau de/.test(hay)) return 'Perfumes & Fragrances';
  if (/lotion|cream|vaseline|jelly|moistur|skincare|serum|sunscreen|butter/.test(hay)) return 'Skincare & Lotions';
  if (/soap|shampoo|pad|sanitary|toothpaste|brush|hygiene|dettol|antiseptic|wash/.test(hay)) return 'Personal Care & Toiletries';
  if (/diaper|baby|infant|maternal|pampers/.test(hay)) return 'Mother & Baby';
  if (/syrup|cough|expectorant/.test(hay)) return 'Cough Syrups';
  if (/fungal|clotrimazole|ketoconazole|ointment/.test(hay)) return 'Antifungal & Creams';
  if (/vitamin|supplement|zinc|omega|calcium|ascorbic/.test(hay)) return 'Vitamins & Supplements';
  if (/paracetamol|ibuprofen|pain|diclofenac|aspirin|acetaminophen/.test(hay)) return 'Painkillers';
  if (/amox|antibiotic|azithro|capsule/.test(hay)) return 'Capsules & Antibiotics';
  if (/thermometer|bandage|plaster|gauze|first aid/.test(hay)) return 'First Aid & Devices';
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

  // 2. If online, query free public product databases (perfumes, cosmetics, supplements, toiletries, OTC goods)
  if (!navigator.onLine) {
    return { found: false, source: 'none' };
  }

  const openFactsEndpoints = [
    `https://world.openbeautyfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`,
    `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`,
    `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`,
  ];

  for (const url of openFactsEndpoints) {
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
          product_name_en?: string;
          brands?: string;
          quantity?: string;
          categories?: string;
        };
      };

      const rawName = (data.product?.product_name || data.product?.product_name_en || '').trim();
      if (data.status === 1 && rawName) {
        const brand = (data.product?.brands || '').split(',')[0].trim();
        const fullName = brand && !rawName.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${rawName}` : rawName;
        return {
          found: true,
          source: 'online',
          name: fullName,
          genericName: brand || '',
          category: inferCategory(data.product?.categories || '', fullName),
          unit: data.product?.quantity?.trim() || 'Piece',
        };
      }
    } catch {
      // Ignore timeout / network error and try next source
    }
  }

  // 3. Fallback to UPCitemdb public trial lookup
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(clean)}`, {
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (res.ok) {
      const data = (await res.json()) as {
        items?: Array<{ title?: string; brand?: string; category?: string; size?: string }>;
      };
      const first = data.items?.[0];
      if (first?.title) {
        return {
          found: true,
          source: 'online',
          name: first.title.trim(),
          genericName: first.brand?.trim() || '',
          category: inferCategory(first.category || '', first.title),
          unit: first.size?.trim() || 'Piece',
        };
      }
    }
  } catch {
    // Ignore CORS / offline / rate limit error
  }

  return { found: false, source: 'none' };
}
