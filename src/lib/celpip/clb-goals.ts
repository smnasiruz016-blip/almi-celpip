// RR-475 gap 14 · CLB goals by immigration program. Static, and taken ONLY from the frozen specs
// (C:\Projects\_handoffs\factory\AlmiCELPIP\CELPIP_official_specs_2026-12.md §8), read 2026-12-18.
// Wording is our own. If IRCC changes a rule, this table is wrong until someone edits it, which is
// why the page always shows the date read and a "check IRCC" link.

export const CLB_GOALS_DATE_READ = "18 December 2026";

export const IRCC_LINKS = [
  {
    label: "IRCC: language test equivalency charts",
    url: "https://www.canada.ca/en/immigration-refugees-citizenship/corporate/publications-manuals/operational-bulletins-manuals/standard-requirements/language-requirements/test-equivalency-charts.html",
  },
  {
    label: "IRCC: citizenship language proof",
    url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/canadian-citizenship/become-canadian-citizen/eligibility/language-proof/step-2.html",
  },
] as const;

export type ClbGoal = {
  program: string;
  test: string;
  goal: string;
  note?: string;
};

export const CLB_GOALS: readonly ClbGoal[] = [
  {
    program: "Express Entry: Federal Skilled Worker",
    test: "CELPIP-General (LS is not accepted)",
    goal: "CLB 7 in Listening, Reading, Writing and Speaking",
  },
  {
    program: "Express Entry: Canadian Experience Class",
    test: "CELPIP-General (LS is not accepted)",
    goal: "CLB 7 in every skill for TEER 0 or 1 jobs; CLB 5 in every skill for TEER 2 or 3 jobs",
  },
  {
    program: "Express Entry: Federal Skilled Trades",
    test: "CELPIP-General (LS is not accepted)",
    goal: "CLB 5 in Listening and Speaking; CLB 4 in Reading and Writing",
  },
  {
    program: "Express Entry ranking points",
    test: "CELPIP-General",
    goal: "CLB 9 earns extra skill-transferability points",
  },
  {
    program: "Canadian citizenship",
    test: "Paragon points to CELPIP-General LS; IRCC's page names CELPIP-G",
    goal: "CLB 4 or higher in Listening and in Speaking",
    note: "Expired results are accepted for citizenship.",
  },
] as const;

export const RESULTS_AGE_RULE =
  "For permanent residence, results must be less than two years old both when you create your Express Entry profile and when you apply.";
