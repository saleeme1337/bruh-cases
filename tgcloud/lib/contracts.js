// Port of the live BRUH CASES weighted trade-up distribution.
const NEXT_RARITY = Object.freeze({ rare: 'epic', epic: 'legend', legend: 'mythic' });

export function getContractNextRarity(rarity) {
  return NEXT_RARITY[rarity] || null;
}

export function getBalancedContractDistribution(pool, stake) {
  if (!Array.isArray(pool) || !pool.length || !Number.isSafeInteger(stake) || stake <= 0) return null;
  const values = pool.map(entry => Number(entry?.value));
  if (values.some(value => !Number.isSafeInteger(value) || value <= 0)) return null;
  if (pool.length === 1) return { weights: [100], expectedValue: values[0], minValue: values[0], maxValue: values[0], targetValue: values[0] };

  const floors = values.map(value => {
    const ratio = value / stake;
    return ratio <= 5 ? 0.04 : ratio <= 20 ? 0.02 : ratio <= 80 ? 0.005 : 0.001;
  });
  const floorTotal = floors.reduce((sum, value) => sum + value, 0);
  if (floorTotal >= 100) return null;
  const remaining = 100 - floorTotal;
  const baseReturn = values.reduce((sum, value, index) => sum + value * floors[index], 0) / 100;
  const minReturn = baseReturn + remaining * Math.min(...values) / 100;
  const maxReturn = baseReturn + remaining * Math.max(...values) / 100;

  if (maxReturn - minReturn < 0.000001) {
    const weights = values.map(() => 100 / values.length);
    weights[0] += 100 - weights.reduce((sum, value) => sum + value, 0);
    return { weights, expectedValue: values.reduce((sum, value, index) => sum + value * weights[index] / 100, 0), minValue: Math.min(...values), maxValue: Math.max(...values), targetValue: minReturn };
  }

  const lowerTarget = minReturn * 1.015;
  const upperTarget = maxReturn * 0.985;
  const target = lowerTarget <= upperTarget ? Math.min(upperTarget, Math.max(lowerTarget, stake * 0.90)) : (minReturn + maxReturn) / 2;
  const logValues = values.map(value => Math.log(value));
  const expectedAt = alpha => {
    const exponents = logValues.map(value => -alpha * value);
    const maxExponent = Math.max(...exponents);
    const scores = exponents.map(value => Math.exp(value - maxExponent));
    const total = scores.reduce((sum, value) => sum + value, 0) || 1;
    return values.reduce((sum, value, index) => sum + value * (floors[index] + remaining * scores[index] / total) / 100, 0);
  };

  let low = -1, high = 1;
  for (let expansion = 0; expansion < 40 && expectedAt(low) < target; expansion++) low *= 2;
  for (let expansion = 0; expansion < 40 && expectedAt(high) > target; expansion++) high *= 2;
  for (let iteration = 0; iteration < 80; iteration++) {
    const mid = (low + high) / 2;
    if (expectedAt(mid) > target) low = mid;
    else high = mid;
  }
  const alpha = (low + high) / 2;
  const exponents = logValues.map(value => -alpha * value);
  const maxExponent = Math.max(...exponents);
  const scores = exponents.map(value => Math.exp(value - maxExponent));
  const total = scores.reduce((sum, value) => sum + value, 0) || 1;
  const weights = floors.map((floor, index) => floor + remaining * scores[index] / total);
  weights[0] += 100 - weights.reduce((sum, value) => sum + value, 0);
  const expectedValue = values.reduce((sum, value, index) => sum + value * weights[index] / 100, 0);
  return { weights, expectedValue, minValue: Math.min(...values), maxValue: Math.max(...values), targetValue: target };
}

export function pickBalancedContractDrop(pool, stake, random = Math.random) {
  const distribution = getBalancedContractDistribution(pool, stake);
  if (!distribution) return null;
  let roll = random() * 100;
  for (let index = 0; index < pool.length; index++) {
    roll -= distribution.weights[index];
    if (roll < 0) return pool[index];
  }
  return pool[pool.length - 1];
}
