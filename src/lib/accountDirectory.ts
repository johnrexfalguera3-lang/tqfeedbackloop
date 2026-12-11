export interface AccountRouteEntry {
  account: string;
  trainerEmail?: string;
  trainerName: string;
  qaEmails: string[];
}

export interface QaRosterEntry {
  name: string;
  role: string;
  accounts: string[];
  email: string;
}

export const ACCOUNT_DIRECTORY: AccountRouteEntry[] = [
  { account: "AMC", trainerEmail: "trainer_amc@gicf.ph", trainerName: "AMC Trainer", qaEmails: ["qa_amc@gicf.ph"] },
  { account: "Amber", trainerEmail: "trainer_amber@gicf.ph", trainerName: "Amber Trainer", qaEmails: ["qa_amber@gicf.ph", "jenny.ducut@gicf.ph"] },
  { account: "Collections", trainerEmail: "trainer_collections@gicf.ph", trainerName: "Trainer Collections", qaEmails: [] },
  { account: "Healthway", trainerEmail: "trainer_healthway@gicf.ph", trainerName: "Trainer Healthway", qaEmails: ["qa_healthway@gicf.ph", "josette.hangsitang@gicf.ph"] },
  { account: "Lazada PSC", trainerEmail: "trainer_laz-psc@gicf.ph", trainerName: "Lazada PSC Trainer", qaEmails: ["qa_laz-psc@gicf.ph", "josette.hangsitang@gicf.ph"] },
  { account: "Miravia", trainerName: "Miravia Trainer", qaEmails: ["qa_miravia@gicf.ph"] },
  { account: "PhilCare", trainerEmail: "trainer_philcare@gicf.ph", trainerName: "PhilCare Trainer", qaEmails: ["qa_philcare@gicf.ph", "Nelson.Juanerio@gicf.ph"] },
  { account: "SPAVI", trainerEmail: "trainer_spavi@gicf.ph", trainerName: "Spavi Trainer", qaEmails: ["qa_spavi@gicf.ph", "MaryAnn.Magday@gicf.ph"] },
  { account: "Sroci", trainerEmail: "trainer_sroci@gicf.ph", trainerName: "Trainer Sroci", qaEmails: [] },
  { account: "TMC", trainerName: "TMC Trainer", qaEmails: [] },
  { account: "Watsons", trainerEmail: "trainer_wtsn@gicf.ph", trainerName: "Watsons Trainer", qaEmails: ["qa_wtsn@gicf.ph", "jenny.ducut@gicf.ph"] },
  { account: "Yakap", trainerEmail: "trainer_yakap@gicf.ph", trainerName: "Yakap Trainer", qaEmails: [] },
];

export const QA_ROSTER: QaRosterEntry[] = [
  { name: "Mary Ann Magday", role: "QA Team Leader", accounts: ["SPAVI"], email: "MaryAnn.Magday@gicf.ph" },
  { name: "Josette Hangsitang", role: "QA Team Leader", accounts: ["Lazada PSC", "Healthway"], email: "josette.hangsitang@gicf.ph" },
  { name: "Nelson Juanerio", role: "QA Team Leader", accounts: ["PhilCare"], email: "Nelson.Juanerio@gicf.ph" },
  { name: "Jenny May Operario", role: "QA Team Leader", accounts: ["Watsons", "Alaska", "Amber"], email: "jenny.ducut@gicf.ph" },
  { name: "Nova Jean Acacio", role: "QA Specialist", accounts: ["Lazada PSC"], email: "qa_laz-psc@gicf.ph" },
  { name: "Annalyn Afable", role: "QA Specialist", accounts: ["PhilCare"], email: "qa_philcare@gicf.ph" },
  { name: "Mary Jane Bobis", role: "QA Specialist", accounts: ["PhilCare"], email: "qa_philcare@gicf.ph" },
  { name: "Shane Ann Chenilla", role: "QA Specialist", accounts: ["PhilCare"], email: "qa_philcare@gicf.ph" },
  { name: "Cecilia Domingo", role: "QA Specialist", accounts: ["PhilCare"], email: "qa_philcare@gicf.ph" },
  { name: "Timothy Mercolita", role: "QA Specialist", accounts: ["PhilCare"], email: "qa_philcare@gicf.ph" },
  { name: "Rachelle Rada", role: "QA Specialist", accounts: ["PhilCare"], email: "qa_philcare@gicf.ph" },
  { name: "Marie Fe Villaruel", role: "QA Specialist", accounts: ["PhilCare"], email: "qa_philcare@gicf.ph" },
  { name: "Jan Ericka Maerich Alvero", role: "QA Specialist", accounts: ["SPAVI"], email: "qa_spavi@gicf.ph" },
  { name: "Clarisse Docot", role: "QA Specialist", accounts: ["SPAVI"], email: "qa_spavi@gicf.ph" },
  { name: "Erly Carreon", role: "QA Specialist", accounts: ["Watsons (L4)"], email: "qa_wtsn@gicf.ph" },
  { name: "Jenny Tabucol", role: "QA Specialist", accounts: ["Watsons (L4)"], email: "qa_wtsn@gicf.ph" },
  { name: "Annie Tiu", role: "QA Specialist", accounts: ["Watsons", "Alaska"], email: "qa_wtsn@gicf.ph" },
  { name: "Rimalyn Clar", role: "QA Specialist", accounts: ["Healthway"], email: "qa_healthway@gicf.ph" },
];

export function resolveAccountRecipients(
  accountName: string,
  extraTo: string[] = [],
  extraCc: string[] = []
): { to: string[]; cc: string[]; trainerName: string } {
  const normalized = accountName.trim().toLowerCase();
  const alias =
    normalized === "lazada" ? "lazada psc" :
    normalized === "philcare" ? "philcare" :
    normalized;

  const matched = ACCOUNT_DIRECTORY.find(
    (entry) =>
      entry.account.toLowerCase() === normalized ||
      entry.account.toLowerCase() === alias
  );

  const rosterMatches = QA_ROSTER.filter((qa) =>
    qa.accounts.some((account) =>
      account.toLowerCase().includes(normalized) ||
      account.toLowerCase().includes(alias)
    )
  ).map((qa) => qa.email);

  const toSet = new Set<string>();
  const ccSet = new Set<string>();

  for (const address of extraTo) {
    if (address.trim()) toSet.add(address.trim());
  }
  if (matched?.trainerEmail) toSet.add(matched.trainerEmail.trim());
  for (const email of matched?.qaEmails || []) ccSet.add(email.trim());
  for (const email of rosterMatches) ccSet.add(email.trim());
  for (const address of extraCc) {
    if (address.trim()) ccSet.add(address.trim());
  }
  for (const address of toSet) ccSet.delete(address);

  return {
    to: Array.from(toSet),
    cc: Array.from(ccSet),
    trainerName: matched?.trainerName || "Assigned Trainer",
  };
}
