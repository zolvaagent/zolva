/**
 * Trench agents traded through Rushr, which shut down in December 2026. While this is false nothing about them shows
 * on the site, no new one can be made and the trench minute does nothing. The code and the recorded data stay.
 *
 * To bring them back: set this to true, add "* * * * *" to the crons in wrangler.jsonc, and restore the terms, the
 * docs and the README lines removed in the same commit as this file.
 */
export const TRENCHES_OPEN: boolean = false;
