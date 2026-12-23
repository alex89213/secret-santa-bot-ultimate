/**
 * Description:  Checks the page to go back to after signing in, so a link can't lead off the site.
 * Author:       Alex
 * @packageDocumentation
 */
const PAGE = /^\/(exchanges|wishlist|servers|groups|party)(\/[\w-]+){0,2}(\?(tab|server)=[\w-]+)?$/;
/** Gets a page of this site to open after signing in, or null for anything else. */
export const returnPath = (path: string | null | undefined) =>
  path && PAGE.test(path) ? path : null;
