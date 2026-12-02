/**
 * Which admin pages a signed-in internal actor can use.
 *
 * Core checks every endpoint's roles; this only shapes the console so a
 * question author is not dropped on pages that answer 403 (dashboard, users,
 * system…). ADMIN sees every admin page; QUESTION_AUTHOR uses the expert portal
 * for agent monitoring and interview question work.
 */

export const QUESTION_BANK_ROLES = ["QUESTION_AUTHOR"] as const;

/** Pages the interview expert (QUESTION_AUTHOR) can use (their APIs accept that role). */
const QUESTION_BANK_PAGES = ["/admin/question-bank", "/admin/rubrics", "/admin/interview-blueprints", "/admin/taxonomy", "/admin/question-quality", "/admin/profile"];

const upper = (roles: readonly string[] | null | undefined) => (roles ?? []).map((role) => role.toUpperCase());

export function isFullAdmin(roles: readonly string[] | null | undefined): boolean {
  return upper(roles).includes("ADMIN");
}

export function hasQuestionBankRole(roles: readonly string[] | null | undefined): boolean {
  const held = upper(roles);
  return QUESTION_BANK_ROLES.some((role) => held.includes(role));
}

/**
 * Whether these roles can use the page at `path`. Unknown roles (profile not
 * read yet) get `true`, so the console never flashes "no access" on load.
 */
export function canOpenAdminPath(path: string, roles: readonly string[] | null | undefined): boolean {
  if (!roles || roles.length === 0 || isFullAdmin(roles)) return true;
  if (!hasQuestionBankRole(roles)) return false;
  return QUESTION_BANK_PAGES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/** Where the console opens for these roles. */
export function adminHomePath(roles: readonly string[] | null | undefined): string {
  if (!roles || roles.length === 0 || isFullAdmin(roles)) return "/admin/dashboard";
  return hasQuestionBankRole(roles) ? "/admin/question-bank" : "/admin/profile";
}

/** Map legacy admin links from the expert's shared QBank components into the expert portal. */
export function expertPathFromAdminPath(path: string): string {
  const expertAreas = ["/admin/question-bank", "/admin/rubrics", "/admin/interview-blueprints", "/admin/taxonomy", "/admin/question-quality"];
  const area = expertAreas.find((prefix) => path === prefix || path.startsWith(`${prefix}/`));
  return area ? path.replace(/^\/admin/, "/expert") : "/expert/dashboard";
}

/** The most senior role, for the badge under the name. */
export function primaryAdminRole(roles: readonly string[] | null | undefined): string | null {
  const held = upper(roles);
  for (const role of ["ADMIN", "QUESTION_AUTHOR"]) {
    if (held.includes(role)) return role;
  }
  return null;
}
