# MaharaTech

**Route:** the site runs Moodle, and Moodle ships a web services layer.

**Endpoint:** the site's own `/webservice/rest/server.php`, with functions such as
`core_course_get_courses`.

**What it returns that we need:** course full name, summary, image, category and the course url.

**Access it needs:** the site has to enable web services and issue a token.

**Verified:** the platform's surface is documented (`docs.moodle.org`, "Using web services"); whether
`maharatech.gov.eg` has it enabled is not confirmed. One MaharaTech row ships today, from a page read.
