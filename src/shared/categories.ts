/** Default category catalogue, seeded on first run. Colours are muted and distinguishable in both themes. */
export interface CategorySeed {
  name: string
  color: string
  icon: string
}

export const DEFAULT_EXPENSE_CATEGORIES: CategorySeed[] = [
  { name: 'Housing', color: '#7c8a9e', icon: 'home' },
  { name: 'Food & Groceries', color: '#5f9e78', icon: 'shopping-basket' },
  { name: 'Restaurants', color: '#d08a55', icon: 'utensils' },
  { name: 'Transportation', color: '#5b8fbf', icon: 'car' },
  { name: 'Shopping', color: '#b7798f', icon: 'shopping-bag' },
  { name: 'Health', color: '#c26a6a', icon: 'heart-pulse' },
  { name: 'Fitness', color: '#4fa3a0', icon: 'dumbbell' },
  { name: 'Entertainment', color: '#9b84c4', icon: 'clapperboard' },
  { name: 'Subscriptions', color: '#8a8fc9', icon: 'repeat' },
  { name: 'Travel', color: '#3f9bb8', icon: 'plane' },
  { name: 'Personal Care', color: '#c98fb0', icon: 'sparkles' },
  { name: 'Education', color: '#c2a54f', icon: 'graduation-cap' },
  { name: 'Bills & Utilities', color: '#8f9c5a', icon: 'receipt' },
  { name: 'Gifts', color: '#d17c95', icon: 'gift' },
  { name: 'Other', color: '#9a9690', icon: 'circle-dashed' }
]

export const DEFAULT_INCOME_CATEGORIES: CategorySeed[] = [
  { name: 'Salary', color: '#3f8f6b', icon: 'briefcase' },
  { name: 'Freelance', color: '#4f8fb0', icon: 'laptop' },
  { name: 'Business', color: '#8a7cc0', icon: 'building-2' },
  { name: 'Investments', color: '#b0913f', icon: 'trending-up' },
  { name: 'Gifts', color: '#c57a93', icon: 'gift' },
  { name: 'Other', color: '#9a9690', icon: 'circle-dashed' }
]

/** Palette offered when creating categories, accounts and goals. */
export const PALETTE = [
  '#7c8a9e', '#5f9e78', '#d08a55', '#5b8fbf', '#b7798f', '#c26a6a', '#4fa3a0', '#9b84c4',
  '#8a8fc9', '#3f9bb8', '#c98fb0', '#c2a54f', '#8f9c5a', '#d17c95', '#3f8f6b', '#9a9690'
]

/** Icons a category may use (lucide names). */
export const CATEGORY_ICONS = [
  'home', 'shopping-basket', 'utensils', 'coffee', 'car', 'fuel', 'bus', 'shopping-bag', 'shirt', 'heart-pulse',
  'pill', 'dumbbell', 'clapperboard', 'music', 'gamepad-2', 'repeat', 'plane', 'sparkles', 'graduation-cap',
  'book-open', 'receipt', 'zap', 'wifi', 'smartphone', 'gift', 'baby', 'paw-print', 'wrench', 'landmark',
  'briefcase', 'laptop', 'building-2', 'trending-up', 'piggy-bank', 'hand-coins', 'circle-dashed'
] as const
