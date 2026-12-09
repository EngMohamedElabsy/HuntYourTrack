'use strict';
/**
 * The seven permissions the admin console offers, in one place.
 *
 * This list used to be copied into both route layers and, separately, into the two
 * seeders. The seeders' copy had drifted: they granted 'moderation', 'catalogue' and
 * 'users', which are not scope names at all, so an administrator created by the seed
 * or by create-admin held three rows no check ever read and no permission any gated
 * section accepted. A fresh database therefore produced an admin who was told
 * "you do not have access to this section" on every page while the API behind it
 * answered 200. Granting the console's own list is the only way a seeded admin is a
 * working one.
 */
const ADMIN_SCOPES = Object.freeze([
  'approve_posts', 'moderate_reports', 'answer_support',
  'manage_users', 'manage_catalogue', 'view_numbers', 'manage_settings',
]);

module.exports = { ADMIN_SCOPES };
