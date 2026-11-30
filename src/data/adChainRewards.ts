export type AdChainStatus = 'LOCKED' | 'OPEN' | 'WATCHED' | 'CLAIMED';

export type AdChainSpeedupTier = '6H' | '12H' | '24H';

export interface AdChainRewardSpec {
  adIndex: number;
  food: number;
  eggs: number;
  grandPrizeSpeedupPool?: readonly AdChainSpeedupTier[];
  labelAr: string;
  shortLabel: string;
}

export const AD_CHAIN_TOTAL_STEPS = 20;
export const AD_CHAIN_SOURCE = 'ADSGRAM_CHAIN' as const;
export const AD_CHAIN_LOCKED_MESSAGE_AR = 'شاهد الإعلان السابق أولاً واستلم مكافأته';

export const AD_CHAIN_REWARD_SCHEDULE: readonly AdChainRewardSpec[] = [
  { adIndex: 1, food: 100, eggs: 0, labelAr: '100 طعام', shortLabel: '100' },
  { adIndex: 2, food: 0, eggs: 1, labelAr: '1 بيضة', shortLabel: '1' },
  { adIndex: 3, food: 200, eggs: 0, labelAr: '200 طعام', shortLabel: '200' },
  { adIndex: 4, food: 0, eggs: 1, labelAr: '1 بيضة', shortLabel: '1' },
  { adIndex: 5, food: 300, eggs: 0, labelAr: '300 طعام', shortLabel: '300' },
  { adIndex: 6, food: 0, eggs: 1, labelAr: '1 بيضة', shortLabel: '1' },
  { adIndex: 7, food: 400, eggs: 0, labelAr: '400 طعام', shortLabel: '400' },
  { adIndex: 8, food: 0, eggs: 1, labelAr: '1 بيضة', shortLabel: '1' },
  { adIndex: 9, food: 500, eggs: 0, labelAr: '500 طعام', shortLabel: '500' },
  { adIndex: 10, food: 0, eggs: 2, labelAr: '2 بيضة', shortLabel: '2' },
  { adIndex: 11, food: 600, eggs: 0, labelAr: '600 طعام', shortLabel: '600' },
  { adIndex: 12, food: 0, eggs: 1, labelAr: '1 بيضة', shortLabel: '1' },
  { adIndex: 13, food: 700, eggs: 0, labelAr: '700 طعام', shortLabel: '700' },
  { adIndex: 14, food: 0, eggs: 2, labelAr: '2 بيضة', shortLabel: '2' },
  { adIndex: 15, food: 800, eggs: 0, labelAr: '800 طعام', shortLabel: '800' },
  { adIndex: 16, food: 0, eggs: 2, labelAr: '2 بيضة', shortLabel: '2' },
  { adIndex: 17, food: 900, eggs: 0, labelAr: '900 طعام', shortLabel: '900' },
  { adIndex: 18, food: 0, eggs: 2, labelAr: '2 بيضة', shortLabel: '2' },
  { adIndex: 19, food: 1000, eggs: 0, labelAr: '1000 طعام', shortLabel: '1000' },
  {
    adIndex: 20,
    food: 1500,
    eggs: 3,
    grandPrizeSpeedupPool: ['6H', '12H', '24H'] as const,
    labelAr: '1500 طعام + 3 بيضة + حبة تسريع تزاوج (6/12/24 ساعة)',
    shortLabel: '1500+3🥚+⚡',
  },
] as const;

export function getAdChainRewardSpec(adIndex: number): AdChainRewardSpec {
  if (!Number.isInteger(adIndex) || adIndex < 1 || adIndex > AD_CHAIN_TOTAL_STEPS) {
    throw new RangeError(`Invalid adIndex ${adIndex}; expected integer 1..${AD_CHAIN_TOTAL_STEPS}`);
  }
  return AD_CHAIN_REWARD_SCHEDULE[adIndex - 1];
}

export function calculateAdChainTotals(): {
  totalFood: number;
  totalEggs: number;
  grandPrizeSpeedupOptions: readonly AdChainSpeedupTier[];
} {
  let totalFood = 0;
  let totalEggs = 0;
  for (const item of AD_CHAIN_REWARD_SCHEDULE) {
    totalFood += item.food;
    totalEggs += item.eggs;
  }
  return {
    totalFood,
    totalEggs,
    grandPrizeSpeedupOptions: ['6H', '12H', '24H'],
  };
}
