/**
 * Trench agents traded through Rushr, which shut down in December 2026. While this is false
 * /trenches is an archive page, no new agent can be made and the trench minute does nothing. The records stay.
 *
 * To bring them back: set this to true, add "* * * * *" to the crons in wrangler.jsonc, and restore the
 * menu link, the terms and the docs from before this file was added.
 */
export const TRENCHES_OPEN: boolean = false;
