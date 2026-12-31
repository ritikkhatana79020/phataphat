// Fourteen invented shops. Store i stands at city.stores[i].
// kind: food (cooked to order) or quick (packed from the shelf). v: true = veg, false = non-veg, null = not food.
const s = (id, name, hi, kind, line, color, ink, prep, items) => ({ id, name, hi, kind, line, color, ink, prep,
  items: items.map(([n, p, v, d], i) => ({ id: id + '-' + i, name: n, price: p, veg: v, desc: d || '' })) });

export const STORES = [
  s('tawa', 'Tawa Toofan', 'तवा तूफान', 'food', 'Pav bhaji and tawa pulao', '#c8321f', '#fff3d6', 24, [['Butter pav bhaji', 160, true, 'Two pav, extra lemon'], ['Cheese pav bhaji', 195, true], ['Tawa pulao', 170, true], ['Masala pav', 70, true], ['Extra pav, two', 25, true]]),
  s('dabba', 'Dabba Express', 'डब्बा एक्सप्रेस', 'food', 'Home-style thalis', '#1f6b45', '#fff6df', 20, [['Veg dabba', 140, true, 'Two sabzi, dal, rice, four chapati'], ['Chicken dabba', 190, false, 'Chicken curry, rice, four chapati'], ['Dal khichdi', 130, true], ['Solkadhi', 45, true]]),
  s('minute', 'Minute Mart', 'मिनिट मार्ट', 'quick', 'Groceries and daily needs', '#1c3fae', '#ffffff', 10, [['Toned milk, 500 ml', 29, true], ['Brown bread', 50, true], ['Eggs, six', 54, false], ['Bananas, six', 42, true], ['Tomatoes, 500 g', 28, true], ['Instant noodles, four', 60, true], ['Phone charging cable', 199, null], ['Dish soap', 99, null]]),
  s('vada', 'Vada Pav Junction', 'वडा पाव जंक्शन', 'food', 'Fried to order, all day', '#e2a012', '#221808', 16, [['Vada pav', 25, true, 'Dry garlic chutney'], ['Cheese vada pav', 45, true], ['Samosa pav', 30, true], ['Kanda bhaji', 60, true], ['Cutting chai', 20, true]]),
  s('biryani', 'Biryani Bakhar', 'बिर्याणी बखर', 'food', 'Dum biryani by the handi', '#6e2142', '#ffe3a6', 28, [['Chicken dum biryani', 260, false, 'With raita'], ['Mutton biryani', 340, false, 'With raita'], ['Veg biryani', 210, true], ['Chicken 65', 220, false], ['Phirni', 80, true]]),
  s('dosa', 'Dosa Darbar', 'डोसा दरबार', 'food', 'Dosa, idli, filter coffee', '#0d7377', '#ffffff', 20, [['Masala dosa', 110, true], ['Mysore masala dosa', 130, true], ['Idli vada', 85, true], ['Onion uttapam', 120, true], ['Filter coffee', 45, true]]),
  s('taaza', 'Taaza Tokri', 'ताजा टोकरी', 'quick', 'Fruit and vegetables', '#3f8f2e', '#ffffff', 10, [['Alphonso mangoes, six', 480, true], ['Onions, 1 kg', 38, true], ['Potatoes, 1 kg', 34, true], ['Coriander bunch', 15, true], ['Watermelon', 85, true], ['Coconut', 45, true]]),
  s('fish', 'Koliwada Kitchen', 'कोळीवाडा किचन', 'food', 'Fish, the coastal way', '#14558f', '#ffffff', 28, [['Surmai thali', 380, false, 'Fried fish, curry, rice, solkadhi'], ['Prawn koliwada', 320, false], ['Bombil fry', 260, false], ['Tandoor bhakri', 30, true]]),
  s('chai', 'Chai Chaukat', 'चाय चौकट', 'food', 'Irani chai and bakes', '#7a4a21', '#fff0d2', 14, [['Irani chai', 35, true], ['Bun maska', 55, true], ['Keema pav', 180, false], ['Mawa cake', 45, true], ['Khari biscuit', 40, true]]),
  s('dawa', 'Dawa Dabba', 'दवा डब्बा', 'quick', 'Pharmacy and care', '#d3354f', '#ffffff', 10, [['Oral rehydration salts, five', 105, null], ['Bandages, twenty', 60, null], ['Hand sanitiser', 75, null], ['Toothpaste', 95, null], ['Sunscreen SPF 50', 349, null]]),
  s('wok', 'Wok on Wheels', 'वॉक ऑन व्हील्स', 'food', 'Bombay-style Chinese', '#b3161b', '#ffd95e', 22, [['Veg hakka noodles', 170, true], ['Chicken fried rice', 210, false], ['Gobi manchurian', 180, true], ['Chilli chicken', 240, false], ['Hot and sour soup', 110, true]]),
  s('sandwich', 'Sandwich Sarkar', 'सँडविच सरकार', 'food', 'Grilled, stacked, chutneyed', '#4a7d14', '#ffffff', 16, [['Bombay grilled sandwich', 110, true], ['Cheese chilli toast', 120, true], ['Chicken club', 210, false], ['Cold coffee', 95, true]]),
  s('meetha', 'Meetha Mahal', 'मीठा महल', 'food', 'Sweets and falooda', '#c2407e', '#ffffff', 14, [['Royal falooda', 160, true], ['Gulab jamun, four', 100, true], ['Kaju katli, 250 g', 290, true], ['Jalebi, 250 g', 110, true], ['Kulfi stick', 60, true]]),
  s('raat', 'Raat Rani Stores', 'रात रानी स्टोअर्स', 'quick', 'Snacks and late-night runs', '#34257a', '#ffffff', 10, [['Salted chips', 30, true], ['Chocolate bar', 90, true], ['Cola, 750 ml', 45, true], ['Vanilla ice cream tub', 180, true], ['AA batteries, four', 120, null], ['Playing cards', 80, null]]),
];
export const storeById = Object.fromEntries(STORES.map((x, i) => [x.id, { ...x, index: i }]));
export const STATES = ['placed', 'accepted', 'picked_up', 'delivered'];
