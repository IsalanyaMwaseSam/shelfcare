import type { Product } from '../types';

export interface StarterCatalogTemplate {
  name: string;
  genericName: string;
  sku: string;
  barcode: string;
  category: string;
  unit: string;
  costPrice: number;
  sellingPrice: number;
  quantity: number;
  reorderLevel: number;
  expiryDate: string;
  batchNumber: string;
  supplier: string;
}

export const UGANDA_STARTER_CATALOG: StarterCatalogTemplate[] = [
  // Cough Syrups
  { name: 'Benylin Wet Cough Syrup 100ml', genericName: 'Guaifenesin + Levomenthol', sku: 'CS-001', barcode: '8901234510010', category: 'Cough Syrups', unit: 'Bottle (100ml)', costPrice: 12000, sellingPrice: 18000, quantity: 24, reorderLevel: 8, expiryDate: '2027-09-30', batchNumber: 'BNL-410', supplier: 'Abacus Pharma Uganda' },
  { name: 'Ascoril Expectorant Syrup 100ml', genericName: 'Salbutamol + Bromhexine', sku: 'CS-002', barcode: '8901234510027', category: 'Cough Syrups', unit: 'Bottle (100ml)', costPrice: 9500, sellingPrice: 15000, quantity: 30, reorderLevel: 10, expiryDate: '2027-07-15', batchNumber: 'ASC-219', supplier: 'Joint Medical Store (JMS)' },
  { name: 'Coughlin Pediatric Syrup 100ml', genericName: 'Diphenhydramine + Ammonium Chloride', sku: 'CS-003', barcode: '8901234510034', category: 'Cough Syrups', unit: 'Bottle (100ml)', costPrice: 4500, sellingPrice: 8000, quantity: 36, reorderLevel: 12, expiryDate: '2027-05-20', batchNumber: 'CGL-112', supplier: 'Surgipharm Uganda' },
  { name: 'Zedex Cough Syrup 100ml', genericName: 'Dextromethorphan + Chlorpheniramine', sku: 'CS-004', barcode: '8901234510041', category: 'Cough Syrups', unit: 'Bottle (100ml)', costPrice: 7000, sellingPrice: 12000, quantity: 18, reorderLevel: 8, expiryDate: '2027-08-10', batchNumber: 'ZDX-305', supplier: 'Abacus Pharma Uganda' },

  // Antifungal & Creams (Fungal Tubes)
  { name: 'Clotrimazole Antifungal Cream 20g', genericName: 'Clotrimazole 1% w/w', sku: 'FT-001', barcode: '8901234520019', category: 'Antifungal & Creams', unit: 'Tube (20g)', costPrice: 2500, sellingPrice: 5000, quantity: 45, reorderLevel: 15, expiryDate: '2027-10-15', batchNumber: 'CLT-508', supplier: 'Joint Medical Store (JMS)' },
  { name: 'Ketoconazole Antifungal Tube 15g', genericName: 'Ketoconazole 2% Cream', sku: 'FT-002', barcode: '8901234520026', category: 'Antifungal & Creams', unit: 'Tube (15g)', costPrice: 3500, sellingPrice: 7000, quantity: 28, reorderLevel: 10, expiryDate: '2027-06-30', batchNumber: 'KTC-332', supplier: 'Abacus Pharma Uganda' },
  { name: 'Candid-B Antifungal Cream 15g', genericName: 'Clotrimazole + Beclometasone', sku: 'FT-003', barcode: '8901234520033', category: 'Antifungal & Creams', unit: 'Tube (15g)', costPrice: 6000, sellingPrice: 10000, quantity: 22, reorderLevel: 8, expiryDate: '2027-04-25', batchNumber: 'CNB-714', supplier: 'Surgipharm Uganda' },
  { name: 'Funbact-A Triple Action Tube 30g', genericName: 'Clotrimazole + Betamethasone + Neomycin', sku: 'FT-004', barcode: '8901234520040', category: 'Antifungal & Creams', unit: 'Tube (30g)', costPrice: 4000, sellingPrice: 8000, quantity: 35, reorderLevel: 12, expiryDate: '2027-11-20', batchNumber: 'FNB-602', supplier: 'Kamps Pharma Kampala' },
  { name: 'Hydrocortisone Skin Cream 15g', genericName: 'Hydrocortisone 1%', sku: 'FT-005', barcode: '8901234520057', category: 'Antifungal & Creams', unit: 'Tube (15g)', costPrice: 2500, sellingPrice: 5000, quantity: 20, reorderLevel: 10, expiryDate: '2027-08-01', batchNumber: 'HYD-118', supplier: 'Joint Medical Store (JMS)' },

  // Painkillers
  { name: 'Paracetamol 500mg (Panadol)', genericName: 'Acetaminophen', sku: 'PK-001', barcode: '8901234500011', category: 'Painkillers', unit: 'Strip (10s)', costPrice: 1000, sellingPrice: 2000, quantity: 160, reorderLevel: 30, expiryDate: '2027-08-30', batchNumber: 'B26-401', supplier: 'Joint Medical Store (JMS)' },
  { name: 'Ibuprofen 400mg Tablets', genericName: 'Ibuprofen', sku: 'PK-002', barcode: '8901234500042', category: 'Painkillers', unit: 'Strip (10s)', costPrice: 2000, sellingPrice: 4500, quantity: 92, reorderLevel: 25, expiryDate: '2027-11-10', batchNumber: 'IBU-330', supplier: 'Surgipharm Uganda' },
  { name: 'Diclofenac 50mg Tablets', genericName: 'Diclofenac Sodium', sku: 'PK-003', barcode: '8901234530032', category: 'Painkillers', unit: 'Strip (10s)', costPrice: 1500, sellingPrice: 3500, quantity: 80, reorderLevel: 20, expiryDate: '2027-09-12', batchNumber: 'DCL-204', supplier: 'Abacus Pharma Uganda' },
  { name: 'Hedex Extra Painkiller', genericName: 'Paracetamol + Aspirin + Caffeine', sku: 'PK-004', barcode: '8901234530049', category: 'Painkillers', unit: 'Strip (10s)', costPrice: 2500, sellingPrice: 5000, quantity: 65, reorderLevel: 20, expiryDate: '2027-12-01', batchNumber: 'HDX-412', supplier: 'Kamps Pharma Kampala' },
  { name: 'Action Pain Relief Tablets', genericName: 'Paracetamol + Aspirin + Caffeine', sku: 'PK-005', barcode: '8901234530056', category: 'Painkillers', unit: 'Strip (4s)', costPrice: 1200, sellingPrice: 2500, quantity: 110, reorderLevel: 30, expiryDate: '2027-10-20', batchNumber: 'ACT-889', supplier: 'Kamps Pharma Kampala' },

  // Capsules & Antibiotics
  { name: 'Amoxicillin 500mg Capsules', genericName: 'Amoxicillin Trihydrate', sku: 'CP-001', barcode: '8901234500028', category: 'Capsules & Antibiotics', unit: 'Strip (10s)', costPrice: 3500, sellingPrice: 7000, quantity: 68, reorderLevel: 20, expiryDate: '2027-04-15', batchNumber: 'AMX-902', supplier: 'Abacus Pharma Uganda' },
  { name: 'Ampiclox 500mg Capsules', genericName: 'Ampicillin + Cloxacillin', sku: 'CP-002', barcode: '8901234540024', category: 'Capsules & Antibiotics', unit: 'Strip (10s)', costPrice: 4500, sellingPrice: 9000, quantity: 50, reorderLevel: 15, expiryDate: '2027-07-20', batchNumber: 'AMP-512', supplier: 'Joint Medical Store (JMS)' },
  { name: 'Omeprazole 20mg Capsules', genericName: 'Omeprazole', sku: 'CP-003', barcode: '8901234500059', category: 'Capsules & Antibiotics', unit: 'Strip (14s)', costPrice: 4000, sellingPrice: 8000, quantity: 9, reorderLevel: 15, expiryDate: '2027-01-12', batchNumber: 'OMP-504', supplier: 'Joint Medical Store (JMS)' },
  { name: 'Doxycycline 100mg Capsules', genericName: 'Doxycycline Hyclate', sku: 'CP-004', barcode: '8901234540048', category: 'Capsules & Antibiotics', unit: 'Strip (10s)', costPrice: 3000, sellingPrice: 6000, quantity: 40, reorderLevel: 15, expiryDate: '2027-09-05', batchNumber: 'DOX-318', supplier: 'Surgipharm Uganda' },
  { name: 'Azithromycin 500mg Tablets', genericName: 'Azithromycin', sku: 'CP-005', barcode: '8901234500097', category: 'Capsules & Antibiotics', unit: 'Pack (3s)', costPrice: 7500, sellingPrice: 15000, quantity: 6, reorderLevel: 12, expiryDate: '2027-01-05', batchNumber: 'AZI-104', supplier: 'Abacus Pharma Uganda' },

  // Antimalarials, Allergy, Digestive & Vitamins
  { name: 'Coartem 20/120mg', genericName: 'Artemether + Lumefantrine', sku: 'AM-001', barcode: '8901234500080', category: 'Antimalarials', unit: 'Pack (24s)', costPrice: 8500, sellingPrice: 15000, quantity: 42, reorderLevel: 15, expiryDate: '2027-06-25', batchNumber: 'COA-615', supplier: 'Joint Medical Store (JMS)' },
  { name: 'Cetirizine 10mg Tablets', genericName: 'Cetirizine HCl', sku: 'AL-001', barcode: '8901234500035', category: 'Allergy & Cold', unit: 'Strip (10s)', costPrice: 1500, sellingPrice: 3500, quantity: 14, reorderLevel: 20, expiryDate: '2027-02-20', batchNumber: 'CET-118', supplier: 'Abacus Pharma Uganda' },
  { name: 'ORS Rehydration Salts', genericName: 'Oral Rehydration Salts', sku: 'DG-001', barcode: '8901234500073', category: 'Digestive & ORS', unit: 'Sachet', costPrice: 800, sellingPrice: 2000, quantity: 130, reorderLevel: 40, expiryDate: '2027-09-18', batchNumber: 'ORS-209', supplier: 'Joint Medical Store (JMS)' },
  { name: 'Vitamin C 1000mg Tubes', genericName: 'Ascorbic Acid', sku: 'VT-001', barcode: '8901234500066', category: 'Vitamins & Supplements', unit: 'Tube (20s)', costPrice: 14000, sellingPrice: 25000, quantity: 30, reorderLevel: 10, expiryDate: '2028-01-01', batchNumber: 'VTC-771', supplier: 'Kamps Pharma Kampala' },
  { name: 'Salbutamol Inhaler 100mcg', genericName: 'Salbutamol', sku: 'AL-002', barcode: '8901234500103', category: 'Allergy & Cold', unit: 'Inhaler', costPrice: 16000, sellingPrice: 28000, quantity: 18, reorderLevel: 8, expiryDate: '2027-10-01', batchNumber: 'SLB-882', supplier: 'Surgipharm Uganda' },

  // Perfumes & Fragrances
  { name: 'Smart Collection Perfume 15ml', genericName: 'Pocket Eau de Parfum', sku: 'PF-001', barcode: '8901234560015', category: 'Perfumes & Fragrances', unit: 'Bottle (15ml)', costPrice: 7000, sellingPrice: 12000, quantity: 35, reorderLevel: 10, expiryDate: '', batchNumber: '', supplier: 'Kampala Beauty Wholesale' },
  { name: 'Oud Mood Eau de Parfum 100ml', genericName: 'Unisex Long-Lasting Perfume', sku: 'PF-002', barcode: '8901234560022', category: 'Perfumes & Fragrances', unit: 'Bottle (100ml)', costPrice: 38000, sellingPrice: 55000, quantity: 12, reorderLevel: 4, expiryDate: '', batchNumber: '', supplier: 'Kampala Beauty Wholesale' },
  { name: 'Nivea Roll-On Deodorant 50ml', genericName: 'Anti-Perspirant Roll-On', sku: 'PF-003', barcode: '8901234560039', category: 'Perfumes & Fragrances', unit: 'Bottle (50ml)', costPrice: 9500, sellingPrice: 15000, quantity: 26, reorderLevel: 8, expiryDate: '', batchNumber: '', supplier: 'City Cosmetics Distributors' },
  { name: 'Rexona Body Spray 150ml', genericName: 'Deodorant Aerosol Spray', sku: 'PF-004', barcode: '8901234560046', category: 'Perfumes & Fragrances', unit: 'Can (150ml)', costPrice: 12000, sellingPrice: 18000, quantity: 20, reorderLevel: 6, expiryDate: '', batchNumber: '', supplier: 'City Cosmetics Distributors' },

  // Skincare, Personal Care & Mother/Baby
  { name: 'Vaseline Petroleum Jelly 100ml', genericName: 'Pure Skin Protecting Jelly', sku: 'SK-001', barcode: '8901234570014', category: 'Skincare & Lotions', unit: 'Jar (100ml)', costPrice: 5500, sellingPrice: 9000, quantity: 40, reorderLevel: 12, expiryDate: '', batchNumber: '', supplier: 'City Cosmetics Distributors' },
  { name: 'Nivea Cocoa Butter Lotion 400ml', genericName: 'Moisturizing Body Lotion', sku: 'SK-002', barcode: '8901234570021', category: 'Skincare & Lotions', unit: 'Bottle (400ml)', costPrice: 19000, sellingPrice: 28000, quantity: 16, reorderLevel: 5, expiryDate: '', batchNumber: '', supplier: 'Kampala Beauty Wholesale' },
  { name: 'Always Ultra Sanitary Pads (8s)', genericName: 'Sanitary Napkins', sku: 'PC-001', barcode: '8901234580013', category: 'Personal Care & Toiletries', unit: 'Pack (8s)', costPrice: 4000, sellingPrice: 6500, quantity: 48, reorderLevel: 15, expiryDate: '', batchNumber: '', supplier: 'Kampala General Traders' },
  { name: 'Dettol Antiseptic Liquid 125ml', genericName: 'Chloroxylenol Antiseptic', sku: 'PC-002', barcode: '8901234580020', category: 'Personal Care & Toiletries', unit: 'Bottle (125ml)', costPrice: 7500, sellingPrice: 12000, quantity: 24, reorderLevel: 8, expiryDate: '2028-04-01', batchNumber: 'DTL-221', supplier: 'Kampala General Traders' },
  { name: 'Baby Diapers Soft Care (Medium)', genericName: 'Disposable Baby Diapers', sku: 'MB-001', barcode: '8901234590012', category: 'Mother & Baby', unit: 'Pack (20s)', costPrice: 14000, sellingPrice: 20000, quantity: 18, reorderLevel: 6, expiryDate: '', batchNumber: '', supplier: 'Kampala General Traders' },
  { name: 'Digital Clinical Thermometer', genericName: 'Fever Thermometer', sku: 'FD-001', barcode: '8901234500110', category: 'First Aid & Devices', unit: 'Piece', costPrice: 10000, sellingPrice: 20000, quantity: 15, reorderLevel: 6, expiryDate: '', batchNumber: '', supplier: 'Kampala MedEquip Ltd' },
];

export function buildStarterProducts(
  pharmacyId: string,
  categories?: string[],
  zeroStock = false
): Product[] {
  const now = new Date().toISOString();
  const list = categories?.length
    ? UGANDA_STARTER_CATALOG.filter((item) => categories.includes(item.category))
    : UGANDA_STARTER_CATALOG;

  return list.map((item) => ({
    id: crypto.randomUUID(),
    pharmacyId,
    name: item.name,
    genericName: item.genericName,
    sku: item.sku,
    barcode: item.barcode,
    category: item.category,
    unit: item.unit,
    costPrice: item.costPrice,
    sellingPrice: item.sellingPrice,
    quantity: zeroStock ? 0 : item.quantity,
    reorderLevel: item.reorderLevel,
    expiryDate: item.expiryDate,
    batchNumber: item.batchNumber,
    supplier: item.supplier,
    isActive: true,
    updatedAt: now,
    deletedAt: null,
  }));
}
