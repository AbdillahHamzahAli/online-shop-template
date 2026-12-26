type Variant = { options: Record<string, string>; stock: number };

/** The variant to show first: one that can be bought, if there is any. */
export function firstChoice<V extends Variant>(variants: V[]): V {
  return variants.find(({ stock }) => stock > 0) ?? variants[0];
}

/** The values of one option, in the order of the variants. */
export function optionValues(variants: Variant[], name: string): string[] {
  return [...new Set(variants.map(({ options }) => options[name]))];
}

/**
 * The variant to show after choosing another value for one option. It keeps as
 * many of the other options as it can, because not every combination exists.
 */
export function chooseOption<V extends Variant>(
  variants: V[],
  current: V,
  name: string,
  value: string,
): V {
  const kept = ({ options }: V) =>
    Object.keys(options).filter(
      (other) => other !== name && options[other] === current.options[other],
    ).length;
  return variants
    .filter(({ options }) => options[name] === value)
    .reduce((best, variant) => {
      const difference = kept(variant) - kept(best);
      const isBetter =
        difference > 0 ||
        (difference === 0 && best.stock === 0 && variant.stock > 0);
      return isBetter ? variant : best;
    });
}
