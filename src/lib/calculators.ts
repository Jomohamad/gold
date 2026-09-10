export interface CalculatorDef {
  slug: string;
  tabKey: string;
  titleKey: string;
  setting: string;
}

const SETTING = (slug: string) => `calculator_${slug}_enabled`;

export const CALCULATORS: CalculatorDef[] = [
  { slug: "gold", tabKey: "calc.tabGold", titleKey: "calc.goldTitle", setting: SETTING("gold") },
  { slug: "manufacturing", tabKey: "calc.tabManufacturing", titleKey: "calc.mfgTitle", setting: SETTING("manufacturing") },
  { slug: "used", tabKey: "calc.tabUsed", titleKey: "calc.usedTitle", setting: SETTING("used") },
  { slug: "investment", tabKey: "calc.tabInvestment", titleKey: "calc.investTitle", setting: SETTING("investment") },
  { slug: "weight", tabKey: "calc.tabWeight", titleKey: "calc.weightTitle", setting: SETTING("weight") },
];

export function calculatorEnabled(
  settings: Record<string, string> | undefined,
  slug: string
): boolean {
  return (settings?.[`calculator_${slug}_enabled`] ?? "1") !== "0";
}