// Every rate in one place. All amounts are whole rupees.
export const RATES = {
  customer: { deliveryBase: 25, deliveryPerKm: 8, freeKm: 1, platformFee: 5, gst: 0.05, minOrder: 49 },
  rider: {
    base: 30,             // for every delivery
    dropPerKm: 12,        // store -> customer
    pickupPerKm: 5,       // rider -> store
    commission: 0.15,     // kept by the platform, from base + distance only
    onTime: 10,           // delivered before the promised time
    careful: 5, carefulAt: 90,  // order arrives in at least this condition
    night: 8, rain: 12,   // extra for each delivery accepted in the dark or in the monsoon
    milestones: [[3, 40], [6, 90], [10, 180], [15, 300]],  // [deliveries today, bonus]
  },
};
const R = Math.round;

export function bill(subtotal, metres, tip = 0) {
  const c = RATES.customer;
  const delivery = R(c.deliveryBase + Math.max(0, metres / 1000 - c.freeKm) * c.deliveryPerKm);
  const gst = R(subtotal * c.gst);
  return { subtotal, delivery, platform: c.platformFee, gst, tip, total: subtotal + delivery + c.platformFee + gst + tip };
}

/** What a rider earns. Commission never touches incentives or tips. */
export function pay({ pickupM, dropM, tip = 0, onTime = false, condition = 0, nth = 0, sky = {} }) {
  const r = RATES.rider;
  const base = r.base, distance = R(dropM / 1000 * r.dropPerKm + pickupM / 1000 * r.pickupPerKm);
  const gross = base + distance, commission = R(gross * r.commission);
  const bonus = { onTime: onTime ? r.onTime : 0, careful: condition >= r.carefulAt ? r.careful : 0, milestone: r.milestones.find(m => m[0] === nth)?.[1] || 0, night: sky.night ? r.night : 0, rain: sky.rain ? r.rain : 0 };
  const incentives = bonus.onTime + bonus.careful + bonus.milestone + bonus.night + bonus.rain;
  return { base, distance, gross, commission, bonus, incentives, tip, total: gross - commission + incentives + tip };
}

export const nextMilestone = n => { const m = RATES.rider.milestones.find(m => m[0] > n); return m ? { at: m[0], bonus: m[1], left: m[0] - n } : null; };
