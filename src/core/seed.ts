// Bundled factual seed dataset shipped inside the extension so first-use and offline mode
// work immediately with zero network dependency.
import rawSeed from '../../data/aliases.json';
import { validateDataset, type Dataset } from './dataset.ts';

const checked = validateDataset(rawSeed);
if (!checked.ok) {
  throw new Error(`Bundled NameWeft dataset is invalid: ${checked.errors.join('; ')}`);
}

export const BUNDLED_DATASET: Dataset = checked.data;
