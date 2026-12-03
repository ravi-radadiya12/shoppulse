/** Hand-written catalog data for Lumen & Loom (plan §7.4). Prices are rupees. */

export const CATEGORIES = ['Kurtas', 'Sarees', 'Dresses', 'Tops', 'Accessories'] as const;
export type CategoryName = (typeof CATEGORIES)[number];

export interface CatalogProduct {
  name: string;
  category: CategoryName;
  price: number;
  description: string;
}

export const SKU_PREFIX: Record<CategoryName, string> = {
  Kurtas: 'KUR',
  Sarees: 'SAR',
  Dresses: 'DRS',
  Tops: 'TOP',
  Accessories: 'ACC',
};

/** Base reorder level per category (the seed adds a small variation). */
export const REORDER_BASE: Record<CategoryName, number> = {
  Kurtas: 20,
  Sarees: 8,
  Dresses: 12,
  Tops: 20,
  Accessories: 25,
};

const k = (name: string, price: number, description: string): CatalogProduct => ({
  name,
  category: 'Kurtas',
  price,
  description,
});
const s = (name: string, price: number, description: string): CatalogProduct => ({
  name,
  category: 'Sarees',
  price,
  description,
});
const d = (name: string, price: number, description: string): CatalogProduct => ({
  name,
  category: 'Dresses',
  price,
  description,
});
const t = (name: string, price: number, description: string): CatalogProduct => ({
  name,
  category: 'Tops',
  price,
  description,
});
const a = (name: string, price: number, description: string): CatalogProduct => ({
  name,
  category: 'Accessories',
  price,
  description,
});

export const PRODUCTS: readonly CatalogProduct[] = [
  // Kurtas (15)
  k(
    'Indigo Block-Print Kurta',
    1899,
    'Hand block-printed in natural indigo on breathable cotton, with a straight cut and side slits. Wash separately the first few times as the dye settles.',
  ),
  k(
    'Mulmul Straight Kurta',
    1299,
    'Featherlight mulmul cotton that softens with every wash. A relaxed straight fit for hot days.',
  ),
  k(
    'Chikankari Georgette Kurta',
    3299,
    'Hand-embroidered chikankari on flowing georgette with a soft inner lining. Dry clean recommended.',
  ),
  k(
    'Khadi Handloom Kurta',
    1599,
    'Handspun khadi with a textured, breathable weave. Gets softer with wear.',
  ),
  k(
    'Rayon Anarkali Kurta',
    1799,
    'A flared rayon anarkali with a smooth drape and a fitted bodice.',
  ),
  k(
    'Linen Mandarin Collar Kurta',
    2199,
    'Pure linen with a mandarin collar and wooden buttons. Cool, crisp and naturally wrinkled.',
  ),
  k(
    'Printed Cotton A-Line Kurta',
    999,
    'Everyday cotton A-line kurta with a small floral print and three-quarter sleeves.',
  ),
  k(
    'Silk Blend Festive Kurta',
    4299,
    'Silk-blend kurta with zari borders, made for festive evenings. Dry clean only.',
  ),
  k(
    'Bandhani Cotton Kurta',
    1499,
    'Traditional Gujarati bandhani tie-dye on soft cotton in bright festive colours.',
  ),
  k(
    'Embroidered Kurta Set',
    3999,
    'Cotton-silk kurta with thread embroidery, sold with matching palazzo pants.',
  ),
  k(
    'Ajrakh Print Kurta',
    1699,
    'Ajrakh block-print in madder red and indigo on a sturdy cotton base.',
  ),
  k(
    'Pintucked Cotton Kurta',
    1199,
    'Crisp cotton with fine pintucks down the yoke. Easy to iron and smart enough for work.',
  ),
  k(
    'Kalamkari Long Kurta',
    2499,
    'Long kurta with hand-painted kalamkari motifs on cotton mul. Slightly loose fit.',
  ),
  k(
    'Chanderi Silk Kurta',
    3499,
    'Sheer-textured chanderi silk cotton with a subtle sheen. Handle gently, dry clean preferred.',
  ),
  k(
    'Basic Cotton Kurta',
    799,
    'Plain combed-cotton kurta in solid colours. A wardrobe staple that washes well.',
  ),
  // Sarees (12)
  s(
    'Banarasi Silk Saree',
    6999,
    'Handwoven Banarasi silk with intricate zari work and a rich pallu. Dry clean only.',
  ),
  s(
    'Kanjivaram Silk Saree',
    6499,
    'Pure mulberry silk from Kanchipuram with a contrast temple border. Store folded in muslin.',
  ),
  s(
    'Chanderi Cotton Silk Saree',
    3299,
    'Lightweight chanderi with gold buttis and a soft sheen. Suitable for day events.',
  ),
  s(
    'Linen Handloom Saree',
    2499,
    'Handloom linen saree with a textured weave and a crisp fall. Machine washable on gentle.',
  ),
  s(
    'Bandhani Georgette Saree',
    2799,
    'Georgette with hand-tied bandhani dots and a gota-patti border.',
  ),
  s(
    'Tussar Silk Saree',
    4999,
    'Rustic tussar silk with a natural golden tone and hand-painted motifs. Dry clean.',
  ),
  s(
    'Cotton Mulmul Saree',
    1699,
    'Airy mulmul cotton saree with a thin woven border. Ideal for summer.',
  ),
  s(
    'Ikat Cotton Saree',
    2299,
    'Double ikat patterns woven in cotton, in earthy tones. Hand wash cold.',
  ),
  s('Organza Floral Saree', 3799, 'Sheer organza with floral embroidery and a satin blouse piece.'),
  s(
    'Maheshwari Silk Saree',
    4299,
    'Silk-cotton Maheshwari with a reversible border and a light drape.',
  ),
  s(
    'Georgette Printed Saree',
    1499,
    'Easy-care printed georgette saree with a pre-stitched pleat option.',
  ),
  s(
    'Pochampally Cotton Saree',
    2999,
    'Handwoven Pochampally ikat cotton with geometric patterns and a contrast pallu.',
  ),
  // Dresses (12)
  d(
    'Floral Midi Dress',
    2299,
    'Rayon midi dress with a bold floral print, a smocked waist and flutter sleeves.',
  ),
  d(
    'Cotton Maxi Dress',
    1999,
    'Breathable cotton maxi with pockets and an adjustable tie at the waist.',
  ),
  d(
    'Crepe Wrap Dress',
    2499,
    'Crepe wrap dress with a flattering V-neck. Dry clean or gentle hand wash.',
  ),
  d(
    'Tiered Cotton Dress',
    1799,
    'Three-tier cotton dress with a relaxed fit. Pre-washed to limit shrinkage.',
  ),
  d(
    'Linen Shirt Dress',
    2699,
    'Linen shirt dress with a belt and rolled sleeves. Naturally creases.',
  ),
  d(
    'Smocked Cotton Sundress',
    1599,
    'Stretchy smocked bodice on a light cotton skirt. Easy summer wear.',
  ),
  d(
    'Satin Slip Dress',
    2999,
    'Bias-cut satin slip dress with adjustable straps. Hand wash cold, do not wring.',
  ),
  d(
    'Block-Print Wrap Dress',
    2199,
    'Hand block-printed cotton wrap dress in a soft earthy palette.',
  ),
  d('A-Line Denim Dress', 2799, 'Mid-weight denim dress with a button front and an A-line skirt.'),
  d(
    'Embroidered Fit-and-Flare Dress',
    3499,
    'Cotton-blend fit-and-flare with tonal embroidery at the yoke.',
  ),
  d(
    'Georgette Party Dress',
    4499,
    'Layered georgette dress with a sequinned neckline. Dry clean only.',
  ),
  d(
    'Rayon Skater Dress',
    1399,
    'Rayon skater dress with a stretch waist. A previous-season style, now discontinued.',
  ),
  // Tops (11)
  t('Cotton Everyday Tee', 599, 'Soft combed-cotton tee with a regular fit. Machine washable.'),
  t('Linen Camisole Top', 899, 'Linen camisole with adjustable straps and a straight hem.'),
  t('Crepe Peplum Top', 1099, 'Crepe peplum top with a back zip. Good for office wear.'),
  t(
    'Block-Print Cotton Shirt',
    1399,
    'Relaxed cotton shirt with a hand block-print and a camp collar.',
  ),
  t('Embroidered Kurti Top', 1199, 'Short kurti-style top with thread embroidery on the neckline.'),
  t('Rayon Tie-Front Top', 999, 'Rayon top with a tie-front detail and puff sleeves.'),
  t('Satin Cowl Neck Top', 1299, 'Satin top with a draped cowl neck. Hand wash cold.'),
  t('Ribbed Knit Crop Top', 699, 'Stretchy ribbed cotton knit crop top that holds its shape.'),
  t('Chambray Button-Down', 1599, 'Lightweight chambray shirt that softens over time.'),
  t('Georgette Ruffle Top', 1099, 'Georgette top with a ruffled yoke and a lined body.'),
  t('Smocked Off-Shoulder Top', 899, 'Smocked cotton off-shoulder top with an elasticated bodice.'),
  // Accessories (10)
  a('Cotton Dupatta', 799, 'Hand-dyed cotton dupatta with tassels. Pairs with most kurtas.'),
  a('Silk Stole', 1999, 'Pure silk stole with a hand-rolled edge. Dry clean only.'),
  a('Hand-Embroidered Potli Bag', 1299, 'Drawstring potli with mirror work and a silk lining.'),
  a('Jute Tote Bag', 899, 'Sturdy jute tote with a cotton lining and an inner zip pocket.'),
  a(
    'Oxidised Silver Jhumkas',
    599,
    'Lightweight oxidised jhumkas with a push-back fastening. Keep dry.',
  ),
  a('Brass Bangle Set', 799, 'Set of six hand-finished brass bangles. Wipe clean and keep dry.'),
  a(
    'Leather Kolhapuri Sandals',
    1799,
    'Hand-stitched leather Kolhapuri sandals with a cushioned insole.',
  ),
  a(
    'Printed Cotton Scarf',
    499,
    'Soft printed cotton scarf. A previous-season print, now discontinued.',
  ),
  a('Hair Scrunchie Set', 399, 'Pack of five cotton scrunchies in assorted prints.'),
  a('Beaded Neckpiece', 1199, 'Handmade beaded neckpiece in a statement length. Store flat.'),
];

export const FIRST_NAMES: readonly string[] = [
  'Aarav',
  'Aditi',
  'Aisha',
  'Ananya',
  'Anil',
  'Arjun',
  'Bhavna',
  'Chetan',
  'Deepa',
  'Dev',
  'Divya',
  'Farhan',
  'Gauri',
  'Harsh',
  'Isha',
  'Jatin',
  'Kavya',
  'Kiran',
  'Lakshmi',
  'Manish',
  'Meera',
  'Mohit',
  'Nandini',
  'Neha',
  'Nikhil',
  'Pooja',
  'Pranav',
  'Priya',
  'Rahul',
  'Riya',
  'Rohan',
  'Sana',
  'Sanjay',
  'Shreya',
  'Sneha',
  'Suresh',
  'Tanvi',
  'Uday',
  'Vikram',
  'Zoya',
];

export const LAST_NAMES: readonly string[] = [
  'Agarwal',
  'Bose',
  'Chopra',
  'Desai',
  'Gupta',
  'Iyer',
  'Jain',
  'Kapoor',
  'Khan',
  'Kulkarni',
  'Mehta',
  'Menon',
  'Nair',
  'Patel',
  'Pillai',
  'Rao',
  'Reddy',
  'Saxena',
  'Shah',
  'Sharma',
  'Singh',
  'Sinha',
  'Trivedi',
  'Verma',
  'Yadav',
];

export interface City {
  name: string;
  state: string;
  /** Share of customers; metros weigh more. */
  weight: number;
}

export const CITIES: readonly City[] = [
  { name: 'Mumbai', state: 'Maharashtra', weight: 20 },
  { name: 'Delhi', state: 'Delhi', weight: 18 },
  { name: 'Bengaluru', state: 'Karnataka', weight: 16 },
  { name: 'Pune', state: 'Maharashtra', weight: 9 },
  { name: 'Hyderabad', state: 'Telangana', weight: 9 },
  { name: 'Chennai', state: 'Tamil Nadu', weight: 8 },
  { name: 'Kolkata', state: 'West Bengal', weight: 8 },
  { name: 'Ahmedabad', state: 'Gujarat', weight: 5 },
  { name: 'Jaipur', state: 'Rajasthan', weight: 4 },
  { name: 'Surat', state: 'Gujarat', weight: 3 },
];
