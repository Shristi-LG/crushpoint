// Links and printed QR codes made before the landing page open a plan at the site's front door. Send them on to the app.
if (/^#[vz]=/.test(location.hash)) location.replace('app.html' + location.hash);
