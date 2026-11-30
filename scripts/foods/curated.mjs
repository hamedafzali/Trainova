// The built-in food list: everyday foods picked from USDA FoodData Central,
// SR Legacy (April 2018, public domain). Each entry names the USDA record it
// takes its per-100 g values from, a friendly name, a category, the meal-plan
// roles it can fill, and household portions in grams.
//
// Roles drive the deterministic meal planner:
//   protein — a main protein for lunch or dinner
//   bprotein — a protein that suits breakfast
//   carb — a starch for lunch or dinner
//   bcarb — a starch that suits breakfast
//   veg — a vegetable side
//   fruit — fruit, for breakfast or a snack
//   fat — an added fat (oil, nuts, avocado)
//   snack — a snack on its own
//
// Rebuild src/data/foods.ts after editing:
//   node scripts/foods/build.mjs <path to FoodData_Central_sr_legacy_food_json_2018-04.json>

export const CURATED = [
  // ── Meat and poultry ────────────────────────────────────────────────────
  { id: "chicken-breast", fdc: 171477, name: "Chicken breast, roasted", cat: "meat", roles: ["protein"], portions: [["1 breast", 172]] },
  { id: "chicken-thigh", fdc: 172388, name: "Chicken thigh, roasted", cat: "meat", roles: ["protein"], portions: [["1 thigh", 70]] },
  { id: "chicken-drumstick", fdc: 172376, name: "Chicken drumstick, roasted", cat: "meat", roles: ["protein"], portions: [["1 drumstick", 44]] },
  { id: "turkey-ground", fdc: 171506, name: "Turkey, ground, cooked", cat: "meat", roles: ["protein"], portions: [["1 patty", 85]] },
  { id: "beef-ground-lean", fdc: 174031, name: "Beef mince, 90% lean, cooked", cat: "meat", roles: ["protein"], portions: [["1 patty", 85]] },
  { id: "beef-ground", fdc: 171797, name: "Beef mince, 80% lean, cooked", cat: "meat", roles: [], portions: [["1 patty", 85]] },
  { id: "beef-sirloin", fdc: 168634, name: "Beef sirloin steak, grilled", cat: "meat", roles: ["protein"], portions: [["1 steak", 170]] },
  { id: "pork-tenderloin", fdc: 168250, name: "Pork tenderloin, roasted", cat: "meat", roles: ["protein"], portions: [["1 serving", 85]] },
  { id: "lamb-ground", fdc: 172544, name: "Lamb mince, cooked", cat: "meat", roles: [], portions: [["1 serving", 85]] },
  { id: "bacon", fdc: 167914, name: "Bacon, baked", cat: "meat", roles: [], portions: [["1 slice", 8]] },
  { id: "ham-deli", fdc: 173863, name: "Ham, sliced, lean deli", cat: "meat", roles: ["bprotein"], portions: [["1 slice", 28]] },
  { id: "sausage", fdc: 171632, name: "Sausage, pork and turkey", cat: "meat", roles: [], portions: [["1 link", 28]] },
  { id: "frankfurter", fdc: 173862, name: "Hot dog, beef", cat: "meat", roles: [], portions: [["1 hot dog", 45]] },
  { id: "beef-jerky", fdc: 167536, name: "Beef jerky", cat: "meat", roles: ["snack"], portions: [["1 piece", 20]] },

  // ── Fish and seafood ────────────────────────────────────────────────────
  { id: "salmon", fdc: 175168, name: "Salmon, cooked", cat: "fish", roles: ["protein"], portions: [["1 fillet", 150]] },
  { id: "tuna-canned", fdc: 173709, name: "Tuna, canned in water", cat: "fish", roles: ["protein"], portions: [["1 can, drained", 142]] },
  { id: "cod", fdc: 171956, name: "Cod, cooked", cat: "fish", roles: ["protein"], portions: [["1 fillet", 180]] },
  { id: "shrimp", fdc: 171971, name: "Shrimp, cooked", cat: "fish", roles: ["protein"], portions: [["1 serving", 85]] },
  { id: "tilapia", fdc: 175177, name: "Tilapia, cooked", cat: "fish", roles: ["protein"], portions: [["1 fillet", 87]] },
  { id: "sardines", fdc: 175139, name: "Sardines in oil, drained", cat: "fish", roles: [], portions: [["1 can", 92]] },
  { id: "mackerel", fdc: 175120, name: "Mackerel, cooked", cat: "fish", roles: [], portions: [["1 fillet", 88]] },

  // ── Eggs ────────────────────────────────────────────────────────────────
  { id: "egg", fdc: 171287, name: "Egg, whole", cat: "egg", roles: ["bprotein"], portions: [["1 large egg", 50]] },
  { id: "egg-boiled", fdc: 173424, name: "Egg, hard-boiled", cat: "egg", roles: ["snack"], portions: [["1 large egg", 50]] },
  { id: "egg-fried", fdc: 173423, name: "Egg, fried", cat: "egg", roles: [], portions: [["1 large egg", 46]] },
  { id: "egg-scrambled", fdc: 172187, name: "Eggs, scrambled", cat: "egg", roles: [], portions: [["1 egg's worth", 61]] },
  { id: "egg-white", fdc: 172183, name: "Egg white", cat: "egg", roles: ["bprotein"], portions: [["1 large white", 33]] },

  // ── Dairy and alternatives ──────────────────────────────────────────────
  { id: "milk-whole", fdc: 171265, name: "Milk, whole", cat: "dairy", roles: [], portions: [["1 cup", 244], ["1 glass", 200]] },
  { id: "milk-2", fdc: 171267, name: "Milk, 2% fat", cat: "dairy", roles: [], portions: [["1 cup", 244], ["1 glass", 200]] },
  { id: "milk-skim", fdc: 171269, name: "Milk, skimmed", cat: "dairy", roles: [], portions: [["1 cup", 245], ["1 glass", 200]] },
  { id: "greek-yogurt-0", fdc: 170894, name: "Greek yogurt, plain, fat-free", cat: "dairy", roles: ["bprotein", "snack"], portions: [["1 pot", 170], ["1 cup", 245]] },
  { id: "greek-yogurt", fdc: 171304, name: "Greek yogurt, plain, whole milk", cat: "dairy", roles: ["bprotein"], portions: [["1 pot", 170], ["1 cup", 245]] },
  { id: "yogurt", fdc: 171284, name: "Yogurt, plain, whole milk", cat: "dairy", roles: [], portions: [["1 cup", 245]] },
  { id: "cottage-cheese", fdc: 172182, name: "Cottage cheese, low-fat", cat: "dairy", roles: ["bprotein", "snack"], portions: [["1/2 cup", 113]] },
  { id: "cheddar", fdc: 173414, name: "Cheddar cheese", cat: "dairy", roles: [], portions: [["1 slice", 28], ["1 tbsp grated", 7]] },
  { id: "mozzarella", fdc: 170847, name: "Mozzarella, part-skim", cat: "dairy", roles: [], portions: [["1 slice", 28]] },
  { id: "feta", fdc: 173420, name: "Feta cheese", cat: "dairy", roles: [], portions: [["1 crumbled tbsp", 9], ["1 serving", 28]] },
  { id: "parmesan", fdc: 171247, name: "Parmesan, grated", cat: "dairy", roles: [], portions: [["1 tbsp", 5]] },
  { id: "cream-cheese", fdc: 173418, name: "Cream cheese", cat: "dairy", roles: [], portions: [["1 tbsp", 15]] },
  { id: "butter", fdc: 173410, name: "Butter", cat: "fat", roles: [], portions: [["1 tsp", 5], ["1 tbsp", 14]] },
  { id: "cream", fdc: 170859, name: "Cream, heavy", cat: "dairy", roles: [], portions: [["1 tbsp", 15]] },
  { id: "ice-cream", fdc: 167575, name: "Ice cream, vanilla", cat: "sweet", roles: [], portions: [["1 scoop", 66]] },
  { id: "almond-milk", fdc: 174832, name: "Almond milk, unsweetened", cat: "dairy", roles: [], portions: [["1 cup", 240]] },
  { id: "soy-milk", fdc: 175215, name: "Soy milk, unsweetened", cat: "dairy", roles: [], portions: [["1 cup", 243]] },
  { id: "whey", fdc: 173180, name: "Whey protein powder", cat: "dairy", roles: ["snack"], portions: [["1 scoop", 30]] },

  // ── Plant proteins and legumes ──────────────────────────────────────────
  { id: "tofu", fdc: 172475, name: "Tofu, firm", cat: "legume", roles: ["protein", "bprotein"], portions: [["1/2 cup", 126]] },
  { id: "tempeh", fdc: 174272, name: "Tempeh", cat: "legume", roles: ["protein"], portions: [["1/2 cup", 83]] },
  { id: "lentils", fdc: 172421, name: "Lentils, cooked", cat: "legume", roles: ["protein"], portions: [["1 cup", 198]] },
  { id: "chickpeas", fdc: 173757, name: "Chickpeas, cooked", cat: "legume", roles: ["protein"], portions: [["1 cup", 164]] },
  { id: "black-beans", fdc: 173735, name: "Black beans, cooked", cat: "legume", roles: ["protein"], portions: [["1 cup", 172]] },
  { id: "kidney-beans", fdc: 173740, name: "Kidney beans, cooked", cat: "legume", roles: [], portions: [["1 cup", 177]] },
  { id: "edamame", fdc: 168411, name: "Edamame", cat: "legume", roles: ["snack"], portions: [["1 cup", 155]] },
  { id: "hummus", fdc: 174289, name: "Hummus", cat: "legume", roles: [], portions: [["1 tbsp", 15]] },

  // ── Grains, bread and starches ──────────────────────────────────────────
  { id: "rice-white", fdc: 168878, name: "White rice, cooked", cat: "grain", roles: ["carb"], portions: [["1 cup", 158]] },
  { id: "rice-brown", fdc: 169704, name: "Brown rice, cooked", cat: "grain", roles: ["carb"], portions: [["1 cup", 195]] },
  { id: "pasta", fdc: 169737, name: "Pasta, cooked", cat: "grain", roles: ["carb"], portions: [["1 cup", 140]] },
  { id: "pasta-wholewheat", fdc: 168910, name: "Whole-wheat pasta, cooked", cat: "grain", roles: ["carb"], portions: [["1 cup", 140]] },
  { id: "egg-noodles", fdc: 168919, name: "Egg noodles, cooked", cat: "grain", roles: [], portions: [["1 cup", 160]] },
  { id: "couscous", fdc: 169700, name: "Couscous, cooked", cat: "grain", roles: ["carb"], portions: [["1 cup", 157]] },
  { id: "quinoa", fdc: 168917, name: "Quinoa, cooked", cat: "grain", roles: ["carb"], portions: [["1 cup", 185]] },
  { id: "bulgur", fdc: 170287, name: "Bulgur, cooked", cat: "grain", roles: ["carb"], portions: [["1 cup", 182]] },
  { id: "oats", fdc: 173904, name: "Oats, dry", cat: "grain", roles: ["bcarb"], portions: [["1/2 cup", 40]] },
  { id: "porridge", fdc: 171675, name: "Porridge, made with water", cat: "grain", roles: [], portions: [["1 cup", 234]] },
  { id: "granola", fdc: 171646, name: "Granola", cat: "grain", roles: [], portions: [["1/2 cup", 61]] },
  { id: "bread-wholewheat", fdc: 172688, name: "Whole-wheat bread", cat: "grain", roles: ["bcarb"], portions: [["1 slice", 32]] },
  { id: "bread-white", fdc: 174924, name: "White bread", cat: "grain", roles: [], portions: [["1 slice", 25]] },
  { id: "bread-multigrain", fdc: 168013, name: "Multigrain bread", cat: "grain", roles: ["bcarb"], portions: [["1 slice", 26]] },
  { id: "pita", fdc: 174915, name: "Pita bread", cat: "grain", roles: [], portions: [["1 pita", 60]] },
  { id: "bagel", fdc: 174899, name: "Bagel, plain", cat: "grain", roles: [], portions: [["1 bagel", 105]] },
  { id: "english-muffin", fdc: 175063, name: "English muffin", cat: "grain", roles: [], portions: [["1 muffin", 57]] },
  { id: "croissant", fdc: 174987, name: "Croissant", cat: "grain", roles: [], portions: [["1 croissant", 57]] },
  { id: "tortilla-flour", fdc: 175037, name: "Flour tortilla", cat: "grain", roles: ["carb"], portions: [["1 tortilla", 49]] },
  { id: "tortilla-corn", fdc: 175036, name: "Corn tortilla", cat: "grain", roles: [], portions: [["1 tortilla", 26]] },
  { id: "pancakes", fdc: 167926, name: "Pancakes", cat: "grain", roles: [], portions: [["1 pancake", 35]] },
  { id: "rice-cakes", fdc: 170250, name: "Rice cakes", cat: "grain", roles: ["snack"], portions: [["1 cake", 9]] },
  { id: "potato-baked", fdc: 170093, name: "Potato, baked", cat: "veg", roles: ["carb"], portions: [["1 medium", 173]] },
  { id: "potato-boiled", fdc: 170440, name: "Potatoes, boiled", cat: "veg", roles: ["carb"], portions: [["1 medium", 136]] },
  { id: "sweet-potato", fdc: 168483, name: "Sweet potato, baked", cat: "veg", roles: ["carb"], portions: [["1 medium", 114]] },

  // ── Vegetables ──────────────────────────────────────────────────────────
  { id: "broccoli", fdc: 169967, name: "Broccoli, cooked", cat: "veg", roles: ["veg"], portions: [["1 cup", 156]] },
  { id: "broccoli-raw", fdc: 170379, name: "Broccoli, raw", cat: "veg", roles: [], portions: [["1 cup", 91]] },
  { id: "spinach", fdc: 168462, name: "Spinach, raw", cat: "veg", roles: ["veg"], portions: [["1 cup", 30]] },
  { id: "romaine", fdc: 169247, name: "Lettuce, romaine", cat: "veg", roles: ["veg"], portions: [["1 cup shredded", 47]] },
  { id: "tomato", fdc: 170457, name: "Tomato", cat: "veg", roles: ["veg"], portions: [["1 medium", 123]] },
  { id: "cucumber", fdc: 168409, name: "Cucumber", cat: "veg", roles: ["veg"], portions: [["1/2 cucumber", 150]] },
  { id: "carrot", fdc: 170393, name: "Carrot", cat: "veg", roles: ["veg", "snack"], portions: [["1 medium", 61]] },
  { id: "bell-pepper", fdc: 170108, name: "Red pepper", cat: "veg", roles: ["veg"], portions: [["1 medium", 119]] },
  { id: "onion", fdc: 170000, name: "Onion", cat: "veg", roles: [], portions: [["1 medium", 110]] },
  { id: "mushrooms", fdc: 169251, name: "Mushrooms", cat: "veg", roles: ["veg"], portions: [["1 cup sliced", 70]] },
  { id: "zucchini", fdc: 169291, name: "Courgette (zucchini)", cat: "veg", roles: ["veg"], portions: [["1 medium", 196]] },
  { id: "cauliflower", fdc: 169986, name: "Cauliflower", cat: "veg", roles: ["veg"], portions: [["1 cup", 107]] },
  { id: "green-beans", fdc: 169961, name: "Green beans", cat: "veg", roles: ["veg"], portions: [["1 cup", 110]] },
  { id: "peas", fdc: 170017, name: "Peas, cooked", cat: "veg", roles: ["veg"], portions: [["1 cup", 160]] },
  { id: "corn", fdc: 169214, name: "Sweetcorn, canned", cat: "veg", roles: [], portions: [["1 cup", 164]] },
  { id: "kale", fdc: 168421, name: "Kale, raw", cat: "veg", roles: ["veg"], portions: [["1 cup", 21]] },
  { id: "asparagus", fdc: 168389, name: "Asparagus", cat: "veg", roles: ["veg"], portions: [["1 spear", 16]] },
  { id: "cabbage", fdc: 169975, name: "Cabbage", cat: "veg", roles: [], portions: [["1 cup shredded", 70]] },
  { id: "avocado", fdc: 171705, name: "Avocado", cat: "fat", roles: ["fat"], portions: [["1/2 avocado", 100]] },

  // ── Fruit ───────────────────────────────────────────────────────────────
  { id: "banana", fdc: 173944, name: "Banana", cat: "fruit", roles: ["fruit"], portions: [["1 medium", 118]] },
  { id: "apple", fdc: 171688, name: "Apple", cat: "fruit", roles: ["fruit"], portions: [["1 medium", 182]] },
  { id: "orange", fdc: 169097, name: "Orange", cat: "fruit", roles: ["fruit"], portions: [["1 medium", 131]] },
  { id: "blueberries", fdc: 171711, name: "Blueberries", cat: "fruit", roles: ["fruit"], portions: [["1 cup", 148]] },
  { id: "strawberries", fdc: 167762, name: "Strawberries", cat: "fruit", roles: ["fruit"], portions: [["1 cup", 152]] },
  { id: "raspberries", fdc: 167755, name: "Raspberries", cat: "fruit", roles: ["fruit"], portions: [["1 cup", 123]] },
  { id: "grapes", fdc: 174683, name: "Grapes", cat: "fruit", roles: [], portions: [["1 cup", 151]] },
  { id: "pear", fdc: 167776, name: "Pear", cat: "fruit", roles: ["fruit"], portions: [["1 medium", 178]] },
  { id: "kiwi", fdc: 168153, name: "Kiwi", cat: "fruit", roles: [], portions: [["1 kiwi", 69]] },
  { id: "mango", fdc: 169910, name: "Mango", cat: "fruit", roles: [], portions: [["1 cup", 165]] },
  { id: "pineapple", fdc: 169124, name: "Pineapple", cat: "fruit", roles: [], portions: [["1 cup", 165]] },
  { id: "watermelon", fdc: 167765, name: "Watermelon", cat: "fruit", roles: [], portions: [["1 wedge", 286]] },
  { id: "peach", fdc: 169928, name: "Peach", cat: "fruit", roles: [], portions: [["1 medium", 150]] },
  { id: "plum", fdc: 169949, name: "Plum", cat: "fruit", roles: ["fruit"], portions: [["1 plum", 66]], aka: ["Zwetschge", "Zwetschgen", "Zwetschke", "Pflaume", "Pflaumen"] },
  { id: "prunes", fdc: 168162, name: "Prunes (dried plums)", cat: "fruit", roles: [], portions: [["1 prune", 10]], aka: ["Trockenpflaumen", "Backpflaumen", "Dörrpflaumen"] },
  { id: "raisins", fdc: 168165, name: "Raisins", cat: "fruit", roles: [], portions: [["1 small box", 43]] },
  { id: "dates", fdc: 168191, name: "Dates, medjool", cat: "fruit", roles: [], portions: [["1 date", 24]] },

  // ── Nuts, seeds and oils ────────────────────────────────────────────────
  { id: "almonds", fdc: 170567, name: "Almonds", cat: "fat", roles: ["fat", "snack"], portions: [["1 handful", 28]] },
  { id: "walnuts", fdc: 170187, name: "Walnuts", cat: "fat", roles: ["fat"], portions: [["1 handful", 28]] },
  { id: "cashews", fdc: 170162, name: "Cashews", cat: "fat", roles: [], portions: [["1 handful", 28]] },
  { id: "peanuts", fdc: 173806, name: "Peanuts, roasted", cat: "fat", roles: [], portions: [["1 handful", 28]] },
  { id: "peanut-butter", fdc: 172470, name: "Peanut butter", cat: "fat", roles: ["fat"], portions: [["1 tbsp", 16]] },
  { id: "chia", fdc: 170554, name: "Chia seeds", cat: "fat", roles: [], portions: [["1 tbsp", 12]] },
  { id: "flaxseed", fdc: 169414, name: "Flaxseed", cat: "fat", roles: [], portions: [["1 tbsp", 10]] },
  { id: "sunflower-seeds", fdc: 170562, name: "Sunflower seeds", cat: "fat", roles: [], portions: [["1 tbsp", 9]] },
  { id: "pumpkin-seeds", fdc: 170556, name: "Pumpkin seeds", cat: "fat", roles: [], portions: [["1 tbsp", 9]] },
  { id: "olive-oil", fdc: 171413, name: "Olive oil", cat: "fat", roles: ["fat"], portions: [["1 tsp", 4.5], ["1 tbsp", 13.5]] },
  { id: "canola-oil", fdc: 172336, name: "Rapeseed (canola) oil", cat: "fat", roles: [], portions: [["1 tbsp", 14]] },
  { id: "coconut-oil", fdc: 171412, name: "Coconut oil", cat: "fat", roles: [], portions: [["1 tbsp", 13.6]] },

  // ── Sauces, spreads and sweets ──────────────────────────────────────────
  { id: "honey", fdc: 169640, name: "Honey", cat: "sweet", roles: [], portions: [["1 tsp", 7], ["1 tbsp", 21]] },
  { id: "jam", fdc: 169641, name: "Jam", cat: "sweet", roles: [], portions: [["1 tbsp", 20]] },
  { id: "sugar", fdc: 169655, name: "Sugar", cat: "sweet", roles: [], portions: [["1 tsp", 4]] },
  { id: "dark-chocolate", fdc: 170273, name: "Dark chocolate, 70–85%", cat: "sweet", roles: [], portions: [["1 square", 10]] },
  { id: "cookie", fdc: 172716, name: "Chocolate chip cookie", cat: "sweet", roles: [], portions: [["1 cookie", 16]] },
  { id: "chips", fdc: 169677, name: "Potato crisps (chips)", cat: "snack", roles: [], portions: [["1 small bag", 28]] },
  { id: "popcorn", fdc: 167959, name: "Popcorn, air-popped", cat: "snack", roles: [], portions: [["1 cup", 8]] },
  { id: "pizza", fdc: 170317, name: "Pizza, cheese", cat: "meal", roles: [], portions: [["1 slice", 107]] },
  { id: "mayonnaise", fdc: 171009, name: "Mayonnaise", cat: "sauce", roles: [], portions: [["1 tbsp", 14]] },
  { id: "ketchup", fdc: 168556, name: "Ketchup", cat: "sauce", roles: [], portions: [["1 tbsp", 17]] },
  { id: "marinara", fdc: 171192, name: "Tomato pasta sauce", cat: "sauce", roles: [], portions: [["1/2 cup", 125]] },
  { id: "italian-dressing", fdc: 171019, name: "Salad dressing, Italian", cat: "sauce", roles: [], portions: [["1 tbsp", 15]] },

  // ── Drinks ──────────────────────────────────────────────────────────────
  { id: "coffee", fdc: 171890, name: "Coffee, black", cat: "drink", roles: [], portions: [["1 cup", 237]] },
  { id: "tea", fdc: 173227, name: "Tea, black", cat: "drink", roles: [], portions: [["1 cup", 237]] },
  { id: "orange-juice", fdc: 169098, name: "Orange juice", cat: "drink", roles: [], portions: [["1 glass", 248]] },
  { id: "cola", fdc: 174852, name: "Cola", cat: "drink", roles: [], portions: [["1 can", 368]] },
  { id: "beer", fdc: 168746, name: "Beer", cat: "drink", roles: [], portions: [["1 bottle", 356]] },
  { id: "wine-red", fdc: 173190, name: "Red wine", cat: "drink", roles: [], portions: [["1 glass", 147]] },
];
