// How the orbit grid's payoff looks, as pure functions of the engine's scene channels.

/** Ring guides brighten with the flash. */
export function guideOpacity(flash: number): number {
  return 0.55 + 0.45 * Math.min(Math.max(flash, 0), 1);
}

/**
 * The shockwave for a wave value in [0, 1] (0 when there is none): it starts fast and slows as it
 * spreads past the outer ring, fading as it goes.
 */
export function shockwave(wave: number, maxRadius: number): { radius: number; opacity: number } {
  if (wave <= 0 || wave >= 1) return { radius: 0, opacity: 0 };
  const eased = 1 - (1 - wave) ** 3;
  return { radius: maxRadius * 1.3 * eased, opacity: 0.85 * (1 - wave) ** 2 };
}
