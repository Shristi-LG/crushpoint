// The planner used to have its own page. Links and printed QR codes that point there open the same plan in 3D.
location.replace('./' + (/^#[vz]=/.test(location.hash) ? location.hash : '#temple'));
