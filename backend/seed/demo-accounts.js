/* The demo seats, in one place, because three files used to hold their own copy.
 *
 * There are two administrator seats and they are not interchangeable:
 *   - `youssef.kamal@example.com` is the head administrator. It takes ADMIN_PASSWORD (or
 *     LITE_ADMIN_PASSWORD), and in full mode it is created only when SEED_DEMO_ADMIN=true.
 *   - `admin@huntyourtrack.local` is the demo console seat. It takes the documented demo password
 *     (`demo_password: true` below) and is created outside production only, so a laptop can open
 *     the console without anyone setting ADMIN_PASSWORD first.
 *
 * This header said the second one was a STUDENT seat, and that was wrong in the expensive
 * direction: scripts/local/demo-admin.js defaulted to it while setting LITE_ADMIN_PASSWORD, the seat was
 * created with the demo password instead, and the script signed in as nobody and reported that an
 * administrator already existed with a different password. Which seat takes which password is the
 * fact this file exists to hold, so it is written here once and read from here.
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
