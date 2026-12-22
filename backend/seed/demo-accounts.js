/* The demo seats, in one place, because three files used to hold their own copy.
 *
 * `admin@huntyourtrack.local` is a STUDENT seat - it is named for the console a demo shows, and its
 * role is student. The administrator is `youssef.kamal@example.com`. That is the kind of fact a
 * second copy gets wrong, and it was: scripts/demo-up.sh printed "admin@huntyourtrack.local" beside
 * the administrator's password, so anyone following that line typed a student address with an admin
 * password, was refused, and concluded the console was broken. The line is generated from this list
 * now, so the address it prints is the address the seed creates with that role.
 *
 * This file holds the seats and their roles and nothing else: the seed fills in the rest (faculty,
 * department, provider binding), and the passwords are the ones the seed is given at run time
 * (DEMO_PASSWORD for these seats, ADMIN_PASSWORD for the administrator), never a literal here.
 */
'use strict';

const DEMO_ACCOUNTS = [
    { email: 'student@huntyourtrack.local', full_name: 'Mariam Adel', role: 'student', faculty: 'computers-ai', department: 'Computer Science', country: 'Egypt' },
    { email: 'employer@huntyourtrack.local', full_name: 'Nadia Fahmy', role: 'employer', faculty: 'computers-ai', department: 'Talent Acquisition', country: 'Egypt' },
    /* A provider seat, provisioned here exactly as an administrator would provision one: bound to a
       provider in the directory by slug, read-only, and never reachable from a registration form. */
    { email: 'provider@huntyourtrack.local', full_name: 'Laila Mansour', role: 'provider', faculty: 'computers-ai', department: 'Partnerships', country: 'Egypt', provider_slug: 'coursera' },
    { email: 'youssef.kamal@example.com', full_name: 'Youssef Kamal', role: 'admin', faculty: 'administration', department: 'platform-ops', country: 'Egypt' },
    /* The seat a demo drives the console from. It is an administrator, and its password is the
       documented demo one, so every role is reachable on a laptop without anybody setting
       ADMIN_PASSWORD first. Outside production only: a published password must not open a console
       in a deployment (backend/seed/seed.js refuses it there and leaves the administrator to
       ADMIN_EMAIL/ADMIN_PASSWORD). It was a STUDENT seat, and an address that says admin landing on
       the student dashboard is exactly the thing that embarrasses a live demo. */
    { email: 'admin@huntyourtrack.local', full_name: 'Omar Haddad', role: 'admin', demo_password: true, faculty: 'administration', department: 'platform-ops', country: 'Egypt' },
];

/** The seat that can open the admin console, or undefined when this build seeds no administrator. */
function adminSeat() {
    return DEMO_ACCOUNTS.find((account) => account.role === 'admin');
}

module.exports = { DEMO_ACCOUNTS, adminSeat };
