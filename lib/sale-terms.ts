export const evaluationBanks = ["SBJ", "滋賀", "UI", "楽天"] as const;
export type EvaluationBank = typeof evaluationBanks[number];
export type SaleTerms = {
  price?: number;
  evaluations?: Partial<Record<EvaluationBank, { amount?: number; checked?: string }>>;
  notes?: string;
};
